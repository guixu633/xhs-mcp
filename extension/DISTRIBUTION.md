# 扩展打包与分发指南

## 方法一：打包成 .crx 文件

### 第一次打包（生成密钥）

1. 打开 Chrome，进入 `chrome://extensions/`
2. 点击 **打包扩展程序** 按钮
3. 扩展程序根目录：选择 `plugin` 文件夹路径
4. 私钥文件：留空（首次打包会自动生成）
5. 点击 **打包扩展程序**

会生成两个文件：
- `plugin.crx` - 扩展安装包
- `plugin.pem` - 私钥文件（**重要！请妥善保管**）

### 后续更新打包

1. 打开 `chrome://extensions/`
2. 点击 **打包扩展程序**
3. 扩展程序根目录：选择 `plugin` 文件夹
4. 私钥文件：选择之前生成的 `plugin.pem` 文件
5. 点击打包

⚠️ **重要**：必须使用同一个 .pem 文件打包，否则会被视为不同的扩展！

---

## 方法二：发布到 Chrome Web Store（非公开）

### 注册开发者账号
1. 访问 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)
2. 支付一次性 $5 注册费
3. 完成开发者验证

### 上传扩展
1. 将 plugin 文件夹打包成 ZIP
2. 在开发者面板点击 **新建项目**
3. 上传 ZIP 文件
4. 填写扩展信息（名称、描述、截图等）

### 设置可见性（关键）

在 **发布设置** 中可以选择：

| 选项 | 说明 |
|-----|------|
| **公开** | 所有人都能搜索和安装 |
| **非公开** | 有链接的人才能访问，搜索不到 |
| **私有** | 仅限指定的 Google 群组成员 |

#### 非公开发布
- 扩展不会出现在搜索结果中
- 你把链接分享给谁，谁就能安装
- 适合小范围分发

#### 私有发布（推荐给团队）
1. 创建一个 [Google 群组](https://groups.google.com/)
2. 邀请需要使用的人加入群组
3. 在发布设置中选择"私有"
4. 指定该群组
5. 只有群组成员能看到和安装

---

## 方法三：企业自托管（高级）

适合公司内部部署，需要：
1. 自己的服务器托管 .crx 文件
2. 配置 update_url 在 manifest.json
3. 通过组策略或 MDM 部署

---

## 推荐方案

| 场景 | 推荐方式 |
|-----|---------|
| 1-3 个人使用 | ZIP 打包 + 开发者模式 |
| 5-20 人小团队 | Chrome Web Store 非公开/私有 |
| 公司内部使用 | Chrome Web Store 私有 + Google 群组 |
| 需要自动更新 | Chrome Web Store（任何可见性） |

---

## 快速打包命令

```bash
# 在 plugin 上级目录执行
cd /Users/swang02/dev

# 打包成 ZIP（用于分发或上传 Web Store）
zip -r xiaohongshu-extractor.zip plugin/ -x "*.git*" -x "*.DS_Store"
```

## 注意事项

1. **.crx 文件限制**：Chrome 从 2018 年开始限制了从非 Web Store 安装 .crx 的能力，普通用户直接拖拽 .crx 到 Chrome 会被阻止

2. **开发者模式警告**：使用开发者模式加载的扩展，每次启动 Chrome 都会弹出警告，但不影响使用

3. **自动更新**：只有通过 Chrome Web Store 发布的扩展才能自动更新



