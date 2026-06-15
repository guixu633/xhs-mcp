import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 读取评论数据
const filePath = path.join(__dirname, 'output', 'note_detail_6916f09f0000000007009c5e_2025-12-10T18-54-05.json');
const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));

const comments = data.comments || [];

// 提取所有评论内容（去重）
const allComments = new Map();
comments.forEach(c => {
  const key = c.id;
  if (!allComments.has(key)) {
    allComments.set(key, {
      id: c.id,
      content: c.content,
      likeCount: parseInt(c.likeCount) || 0,
      user: c.user.nickname,
      subComments: (c.subComments || []).map(sub => ({
        content: sub.content,
        likeCount: parseInt(sub.likeCount) || 0,
        user: sub.user.nickname,
        replyTo: sub.replyTo || ''
      }))
    });
  }
});

const uniqueComments = Array.from(allComments.values());

// 统计
const stats = {
  totalMainComments: uniqueComments.length,
  totalSubComments: uniqueComments.reduce((sum, c) => sum + c.subComments.length, 0),
  totalLikes: uniqueComments.reduce((sum, c) => sum + c.likeCount, 0) + 
              uniqueComments.reduce((sum, c) => sum + c.subComments.reduce((s, sub) => s + sub.likeCount, 0), 0)
};

// 主题分类关键词
const themes = {
  '自我保护/反诈意识': ['反诈', '自我保护', '保护', '防御', '警惕', '谨慎', '小心'],
  '回避型/不适合恋爱': ['回避', '不适合', '不适合恋爱', '不值得', '不公平', '恋爱关系'],
  '暧昧/不想认真': ['暧昧', '不想谈', '不乐意', '不想认真', '不想恋爱'],
  '自私/自我保护': ['自私', '不会爱', '学爱', '坚持', '几个月'],
  '需要被爱/被选择': ['需要', '被爱', '被选择', '坚定', '证明', '很多很多'],
  '共情/敏感': ['共情', '敏感', '难过', '小事', '很久'],
  '说反话/推开': ['说反话', '反话', '推开', '推远', '生气'],
  '认同/共鸣': ['我也是', '一样', '全中', '认同', '同意', '确实'],
  '安慰/鼓励': ['不是', '没关系', '可以', '值得', '不要'],
  '其他观点': []
};

// 分类评论
const categorized = {};
Object.keys(themes).forEach(theme => {
  categorized[theme] = [];
});

uniqueComments.forEach(comment => {
  let categorized_flag = false;
  const content = comment.content.toLowerCase();
  
  for (const [theme, keywords] of Object.entries(themes)) {
    if (theme === '其他观点') continue;
    
    for (const keyword of keywords) {
      if (content.includes(keyword.toLowerCase())) {
        categorized[theme].push(comment);
        categorized_flag = true;
        break;
      }
    }
    if (categorized_flag) break;
  }
  
  if (!categorized_flag) {
    categorized['其他观点'].push(comment);
  }
});

// 生成报告
const report = `# 评论区分析报告

## 📊 数据概览

- **笔记标题**: ${data.title}
- **主评论数**: ${stats.totalMainComments} 条
- **子评论数**: ${stats.totalSubComments} 条
- **总互动数**: ${stats.totalMainComments + stats.totalSubComments} 条
- **总点赞数**: ${stats.totalLikes} 👍

---

## 🔥 Top 10 热门评论

${uniqueComments
  .sort((a, b) => b.likeCount - a.likeCount)
  .slice(0, 10)
  .map((c, i) => `${i + 1}. **${c.content.substring(0, 80)}${c.content.length > 80 ? '...' : ''}**
   - 👤 ${c.user} | 👍 ${c.likeCount} | 💬 ${c.subComments.length}条回复`)
  .join('\n\n')}

---

## 🏷️ 主题分类分析

${Object.entries(categorized)
  .filter(([theme, comments]) => comments.length > 0)
  .sort((a, b) => b[1].length - a[1].length)
  .map(([theme, comments]) => {
    const totalLikes = comments.reduce((sum, c) => sum + c.likeCount, 0);
    const topComments = comments
      .sort((a, b) => b.likeCount - a.likeCount)
      .slice(0, 3);
    
    return `### ${theme} (${comments.length}条, 共${totalLikes}👍)

${topComments.map((c, i) => `${i + 1}. "${c.content.substring(0, 100)}${c.content.length > 100 ? '...' : ''}" (👍${c.likeCount})`).join('\n')}`;
  })
  .join('\n\n')}

---

## 💭 核心观点归纳

### 1. 自我保护意识强烈
很多用户表示自己有强烈的"反诈意识"或"自我保护系统"，认为这不是自私，而是必要的防御机制。这种观点获得了很高的认同（780👍）。

### 2. 回避型依恋模式
部分用户认识到自己是"回避型"，认为这种模式不适合恋爱，会导致不公平的恋爱关系。但也有评论认为"哪有什么值不值"，不应该因此放弃恋爱。

### 3. 暧昧与认真的矛盾
一些用户表示"只喜欢暧昧，真谈上了又不乐意了"，反映了对亲密关系的矛盾心理。

### 4. 需要被坚定选择
很多评论提到需要"很多很多的爱"、"被坚定的选择"、"用行动证明爱我"，反映了对安全感和确定性的强烈需求。

### 5. 高敏感特质
部分用户提到"共情能力太强"、"因为很小的事情都能难过很久"，体现了高敏感人群的特点。

### 6. 沟通方式问题
"喜欢说反话"、"生气时会把人推得远远的"反映了在亲密关系中的沟通障碍。

---

## 📈 情感倾向分析

- **认同/共鸣**: 大部分评论都表示"我也是这样"、"全中"，说明这个话题引起了广泛共鸣
- **自我反思**: 很多评论在描述自己的特点时带有一定的自我认知和反思
- **寻求理解**: 评论中透露出希望被理解和接纳的诉求
- **矛盾心理**: 既渴望亲密关系，又害怕受伤的矛盾心理在评论中反复出现

---

## 🎯 总结

评论区主要围绕"不适合恋爱的女生特征"展开讨论，用户们通过分享自己的经历和感受，形成了一个关于亲密关系、自我保护、情感需求的深度对话。整体氛围是理解和支持的，大家通过共鸣找到了归属感。

`;

// 保存报告
const reportPath = path.join(__dirname, 'output', 'comments_analysis.md');
fs.writeFileSync(reportPath, report, 'utf-8');

console.log(report);
console.log(`\n✅ 分析报告已保存到: ${reportPath}`);









