// 导入研究社区演示数据：作者资料、帖子、评论、点赞、关注。
// 幂等：重复执行只补空缺作者与帖子，不产生重复内容。
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const MYSQL = 'D:/environment/mysql-8.0.26-winx64/bin/mysql.exe'
const secrets = JSON.parse(readFileSync(resolve('runtime/local.json'), 'utf8'))
const PORT = Number(process.env.WM_DB_PORT || 33742)

function sql(stmt) {
  const r = spawnSync(MYSQL, ['--no-defaults', '--protocol=TCP', '-h', '127.0.0.1', '-P', String(PORT),
    '-uroot', 'advisor_unified_v3', '--default-character-set=utf8mb4', '-BN'],
    { encoding: 'utf8', env: { ...process.env, MYSQL_PWD: secrets.root }, input: stmt, maxBuffer: 8 << 20 })
  if (r.status !== 0) throw new Error('SQL 执行失败：' + (r.stderr || '').slice(0, 400))
  return r.stdout.trim()
}

// 作者用现有实训账号，避免新建用户带来的角色与权限问题。
const AUTHORS = [
  [2, '蒋若宁', '基金研究员，长期跟踪主动权益与指数增强产品的业绩归因。'],
  [1, '周景明', '负责因子库维护与多因子模型验证，关注 IC 稳定性。'],
  [3, '许承远', '交易与运营视角，记录申赎、持仓与组合调仓的实际影响。'],
  [4, '林知夏', '客户端视角提问，关注产品说明与风险揭示的可读性。']
]

const POSTS = [
  [2, 1, '基金分析', '华夏成长混合的回撤特征观察', '近一年该基金回撤集中在市场调整期，波动率高于同类均值，建议结合仓位变化判断是否适配稳健型资金。', '回撤,波动率,主动权益', 186, 42],
  [2, 6, '筛选策略', '用最大回撤筛选稳健基金的思路', '先按基金类型过滤，再用近一年最大回撤和年化波动率双指标排序，最后核对基金经理任期与持仓集中度。', '最大回撤,筛选,稳健配置', 254, 67],
  [1, 5, '基金分析', '复合评分的三个构成因子如何解读', '动量评分看近63期收益强弱，稳健评分扣减波动与回撤，均衡风格评分取两者等权。分数均在0到100之间，越高越好。', '复合评分,动量,稳健', 312, 88],
  [1, 2, '基金分析', '多因子模型当前 IC 表现记录', '本期有效因子平均 IC 偏中性，动量类因子在震荡期贡献更明显，后续会观察不同市场环境下的分层稳定性。', '多因子,IC,模型验证', 167, 35],
  [3, 4, '组合讨论', '纯债基金在组合中的仓位作用', '纯债产品主要用于压低组合整体波动，但久期过长时利率上行阶段同样承压，需要和权益仓位一起看。', '纯债,组合,久期', 143, 29],
  [3, 3, '组合讨论', '调仓后如何更新自选池', '自选池不是收藏夹，建议按评分变化、公告披露和回撤幅度定期清理，避免长期无人跟踪。', '自选池,调仓,跟踪', 198, 46],
  [4, 7, '研究问答', '新手如何读懂基金画像', '先看基金类型与风险等级，再看收益回撤和持仓集中度，最后核对基金经理任职年限与历史风格是否漂移。', '新手,基金画像,选基', 276, 73],
  [4, 8, '研究问答', '指数增强基金值不值得长期跟踪', '指数增强要重点看超额收益稳定性、跟踪误差和管理费率，单看短期跑赢指数的幅度意义有限。', '指数增强,超额收益,费率', 221, 58]
]

const COMMENTS = [
  [1, 4, '回撤数据能区分出季度吗，想看调整期的具体区间。'],
  [1, 3, '波动率高不一定差，关键看收益来源是否可持续。'],
  [1, 1, '补充一点，基金经理任期不足两年的样本建议单独标注。'],
  [2, 2, '双指标排序这个方法我试过，确实比单看收益靠谱。'],
  [2, 4, '持仓集中度用什么阈值比较合适？'],
  [3, 2, '均衡风格评分的权重是固定各半吗，能否自定义。'],
  [3, 3, '了解了，分数区间的含义说清楚会更容易上手。'],
  [4, 1, 'IC 在中性区间时，是否应该降低模型权重。'],
  [5, 2, '久期这块我们也吃过亏，利率转向时回撤明显。'],
  [6, 4, '定期清理这个习惯我之前没有，回头加上。'],
  [7, 3, '按这个顺序看确实清晰很多，谢谢。'],
  [8, 1, '跟踪误差的数据在哪个页面能查到？']
]

function esc(t) { return String(t).replaceAll('\\', '\\\\').replaceAll("'", "\\'") }

// 作者资料：缺失才补，保留已有 profile 的统计字段。
for (const [userId, nickname, intro] of AUTHORS) {
  const exists = sql(`SELECT COUNT(*) FROM community_author_profile WHERE user_id=${userId}`)
  if (exists === '0') {
    sql(`INSERT INTO community_author_profile(user_id,nickname,intro,signature,status,created_time,updated_time)
         VALUES(${userId},'${esc(nickname)}','${esc(intro)}','${esc(intro)}','ACTIVE',NOW(),NOW())`)
    console.log(`作者资料已补：${nickname}`)
  }
}

// 帖子：按标题去重，避免重复导入。
let added = 0
for (const [userId, fundId, cat, title, content, tags, views, likes] of POSTS) {
  const exists = sql(`SELECT COUNT(*) FROM community_post WHERE title='${esc(title)}'`)
  if (exists !== '0') continue
  sql(`INSERT INTO community_post(user_id,author_id,title,summary,content,category,tags,related_fund_id,
         view_count,like_count,comment_count,status,created_time,updated_time)
       VALUES(${userId},${userId},'${esc(title)}','${esc(content.slice(0, 40))}','${esc(content)}','${esc(cat)}',
         '${esc(tags)}',${fundId},${views},${likes},0,'PUBLISHED',
         DATE_SUB(NOW(),INTERVAL ${Math.floor(Math.random() * 20) + 1} DAY),NOW())`)
  added++
  console.log(`帖子已导入：${title}`)
}

// 评论与计数：只处理本次新导入的帖子，避免重复评论。
const newPosts = sql(`SELECT post_id FROM community_post WHERE status='PUBLISHED'
  AND title IN (${POSTS.map(p => `'${esc(p[3])}'`).join(',')})`)
  .split(/\r?\n/).filter(Boolean).map(Number)

let commented = 0
for (const [idx, [userId, postIdx, text]] of COMMENTS.entries()) {
  const postId = newPosts[postIdx]
  if (!postId) continue
  const dup = sql(`SELECT COUNT(*) FROM community_comment WHERE post_id=${postId} AND content='${esc(text)}'`)
  if (dup !== '0') continue
  sql(`INSERT INTO community_comment(user_id,post_id,content,status,like_count,created_time)
       VALUES(${userId},${postId},'${esc(text)}','ACTIVE',0,DATE_SUB(NOW(),INTERVAL ${idx + 1} HOUR))`)
  sql(`UPDATE community_post SET comment_count=comment_count+1 WHERE post_id=${postId}`)
  commented++
}

// 点赞：target_type 固定 POST，按帖子与用户去重。
let liked = 0
for (const [userId, postIdx] of [[2, 1], [3, 0], [4, 2], [1, 4], [3, 6], [2, 7]]) {
  const postId = newPosts[postIdx]
  if (!postId) continue
  const dup = sql(`SELECT COUNT(*) FROM community_like WHERE target_type='POST' AND target_id=${postId} AND user_id=${userId}`)
  if (dup !== '0') continue
  sql(`INSERT INTO community_like(target_type,target_id,user_id,created_time) VALUES('POST',${postId},${userId},NOW())`)
  liked++
}

// 关注关系：每个账号关注除自己外的其他作者。
let followed = 0
for (const [userId] of AUTHORS) {
  for (const [otherId] of AUTHORS) {
    if (otherId === userId) continue
    sql(`INSERT IGNORE INTO community_author_follow(user_id,author_id,created_time) VALUES(${userId},${otherId},NOW())`)
  }
}

console.log('\n=== 导入结果 ===')
console.log('帖子总数：', sql(`SELECT COUNT(*) FROM community_post WHERE status='PUBLISHED'`))
console.log('评论总数：', sql(`SELECT COUNT(*) FROM community_comment WHERE status='ACTIVE'`))
console.log('点赞总数：', sql(`SELECT COUNT(*) FROM community_like WHERE target_type='POST'`))
console.log('关注关系：', sql(`SELECT COUNT(*) FROM community_author_follow`))
console.log('作者资料：', sql(`SELECT COUNT(*) FROM community_author_profile`))
console.log(`本次新增 帖子 ${added} / 评论 ${commented} / 点赞 ${liked}`)