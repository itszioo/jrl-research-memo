# JRl Research · 投资研究观察备忘录

零后端、零登录、零外部 CDN 的纯静态中英双语投研看板（高盛研究备忘录风格），包含：
- **美股指数与个股看板**：`SPX`、`NDX`（含前 20 大成分股与权重）、`V`（Visa）、`MA`（Mastercard）
- **原生 SVG 日 K 线与成交量图**（含 `MA5` / `MA10`、20/40/60 日切换）与**双滑块情景推演模式**
- **5 位投资大师独立视角**：巴菲特、段永平、芒格、迈克尔·伯里、瑞·达利欧（点击展开 GitHub 蒸馏提示词）
- **个股财报日程 + 电话会看点并排面板 + 近 12 个月雷点兑现表 + 新标签深度解读页（`brief.html`）**
- **6 条硬规则防幻觉校验器**：`scripts/validate_data.py`

---

## 本地预览与日常命令

```powershell
# 启动本地静态预览服务器（避免 file:// 跨域）
python -m http.server 8000 --directory web

# 更新每日 OHLCV 与成交量（SPX / NDX / V / MA）
python scripts/update_daily_ohlcv.py

# 运行 6 条硬规则防幻觉数据校验
python scripts/validate_data.py
```

---

## 一、部署到 GitHub Pages（含工作日自动更新 K 线）

项目已内置两套 GitHub Actions 工作流：
- `.github/workflows/update-ohlcv.yml`：每个美股交易日收盘后自动抓取最新日 K 线与成交量并提交到 `web/data/market_ohlcv.json`。
- `.github/workflows/deploy-pages.yml`：代码推送或数据自动更新完成后，自动将 `web/` 发布到 GitHub Pages。

### 部署步骤
1. 登录 GitHub，新建一个 **Public** 仓库（例如 `jrl-research-memo`）。
2. 将本项目全部文件推送/上传到仓库的 `main` 分支（可用 [GitHub Desktop](https://desktop.github.com/) 或安装 Git 后 `git push`）。
3. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **`GitHub Actions`**。
4. 进入 **Settings → Actions → General → Workflow permissions**，确认勾选 **`Read and write permissions`**（允许自动更新脚本提交最新 K 线数据）。
5. 到 **Actions** 页面等待部署变绿，即可访问：
   `https://<你的GitHub用户名>.github.io/jrl-research-memo/`

---

## 二、申领带 `john` 的 DigitalPlat 免费域名并绑定

1. **注册 DigitalPlat 账号并完成 KYC**
   - 打开 `https://dash.domain.digitalplat.org/auth/register`，用常用邮箱注册并激活。
   - 登录后按提示完成 **GitHub KYC 验证**。
2. **挑选并注册免费域名**
   - 进入 **Domain Registration**，选择 `.dpdns.org` 或 `.us.kg` 等可用后缀，搜索带 `john` 的前缀，例如：
     - `john-research.dpdns.org`
     - `johnmemo.dpdns.org`
     - `john-jrl.us.kg`
3. **通过 Cloudflare DNS 绑定到 GitHub Pages**
   - 登录 Cloudflare 添加该域名，将分配的两个 NS 地址填回 DigitalPlat 控制台的 **Name Servers**。
   - 在 Cloudflare DNS 添加一条记录：
     - **类型**：`CNAME`
     - **名称**：`@`（若做子域则填子域前缀）
     - **目标**：`<你的GitHub用户名>.github.io`
   - 在 GitHub 仓库的 **Settings → Pages → Custom domain** 填入你的完整域名并勾选 **Enforce HTTPS**（或在项目中添加 `web/CNAME` 文件写入域名）。
4. **免费续期提醒**
   - DigitalPlat 免费域名一般有效期 1 年，到期前记得登录控制台点击免费 **Renew** 续期。
