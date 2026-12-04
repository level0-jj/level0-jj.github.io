---
title: 从零搭建个人加密通信测试环境：AWS Lightsail + 3X-UI (VLESS + REALITY)
date: 2026-12-01 19:46:06
tags: [vps, 网络, AWS, 3X-UI, VLESS]
categories: [系统折腾]
---

> **免责声明（Disclaimer）**
>
> 1. **仅限技术学习与实验研究**：本文仅用于记录个人在 Linux 服务器运维、TCP/TLS 传输协议原理、BBR 拥塞控制以及加密通信链路配置方面的学习过程与实验笔记，适用于访问海外开源代码仓库、学术文献检索及合法授权的远程开发调试等场景。
> 2. **不提供任何服务与资源**：本文不提供、不出售、也不分发任何现成的网络节点、订阅链接、账号或代理工具；文中所有配置参数与示例 IP/域名均仅为技术演示格式。
> 3. **合法合规使用原则**：请读者严格遵守所在国家及地区的法律法规，以及云服务商（如 AWS 等）的服务条款（ToS）。任何因未遵守当地法律法规或违规使用云资源而产生的后果与责任，均由操作者本人自行承担，与本文作者无关。
> 4. **其他声明**：本文内容仅供参考，不构成任何生产环境部署建议；如涉及任何不当或侵权内容，请联系作者删除。

## 前言

在日常开发与科研学习中，有时需要一个**独立、IP 相对纯净、用来稳定调试海外开发工具与 AI 接口（如 ChatGPT、Claude、Gemini 等官方 API/文档）**的云端测试环境。租用一台合规的海外云主机搭建个人专属的加密传输链路，是相对可控且省心的方案之一。

（本文主要是个人折腾记录，写法比较精简，实际操作时遇到报错也可直接对照日志排查或让 AI 助手辅助定位。）

本文记录了从零开始的完整实验流程：选用 **[Amazon Lightsail](https://aws.amazon.com/lightsail/pricing/)**（新用户可享一定的免费试用额度抵扣，之后基础配置按需约 `$5/月`）东京机房搭配开源面板 **[3X-UI](https://github.com/MHSanaei/3x-ui)**，采用目前主流的 **VLESS + TCP(RAW) + REALITY + Vision** 传输方案。整套架构**无需购买域名**，也无需手动配置复杂的网页反向代理。

---

## 一、为什么选择这套方案？

| 环节           | 方案选择                                                      | 核心优势                                                                                             |
| :------------- | :------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------- |
| **服务器地区** | 日本东京（Tokyo）                                             | 物理距离近、延迟低；大厂原生日本 IP 对主流 AI 服务支持友好；可以根据自己的ai plan选择                |
| **VPS 服务商** | [Amazon Lightsail](https://aws.amazon.com/lightsail/pricing/) | 新账号可享 [AWS Free Tier](https://aws.amazon.com/free/) 免费赠金抵扣，按月计费、可随时删机重建换 IP |
| **管理面板**   | [3X-UI](https://github.com/MHSanaei/3x-ui)                    | 开源可视化面板，支持中文、自动签发 IP 证书与一键生成客户端配置                                       |
| **传输协议**   | VLESS + REALITY + Vision                                      | 无需域名即可实现 TLS 1.3 特征对齐，链路稳定性较好                                                     |

---

## 二、注册 AWS 并创建东京 Lightsail 实例

### 1. 注册 AWS 账号注意事项

- **账单信息如实填写**：AWS 风控较严，注册页面的国家/地区、地址（建议用英文或拼音填写）以及手机号尽量与所绑定的银行卡账单信息保持一致，避免触发账号审核。
- **银行卡准备**：支持 Visa / Mastercard 的外币信用卡或支持境外无卡支付的借记卡（推荐招商银行借记卡，基本无限制）。
- **免费额度说明**：新注册账号在 [AWS Free Tier](https://aws.amazon.com/free/) 下会自动获得免费赠金，创建 Lightsail 时直接选择常规的 `$5/月` 或 `$7/月` 套餐即可自动优先抵扣。

### 2. 创建实例

1. 登录 AWS 控制台，搜索并进入 **Lightsail**，点击 **Create instance（创建实例）**。
2. **Instance location（地区）**：选择 **Tokyo（ap-northeast-1）**。
3. **Select a platform（平台）**：选择 **Linux operating system**（纯系统，不要选预装应用）。
4. **Select a blueprint（系统镜像）**：选择 **Debian 12**（轻量稳定，脚本兼容性好）。
5. **Choose your instance plan（套餐）**：
   - **Plan type**：保持 `General purpose`。
   - **Network type**：保持 `Dual-stack`（包含公网 IPv4，切勿选 `IPv6-only`）。
   - **Size**：选择 **$5/月**（512 MB 内存 / 1 TB 流量）或 **$7/月**（1 GB 内存 / 2 TB 流量）。
6. 取消勾选 `Enable Automatic Snapshots`（避免额外产生快照存储费），点击 **Create instance**。等待约 1 分钟，状态变为 **Running** 后记录下公网 IPv4 地址。

---

## 三、配置 Lightsail 防火墙端口

进入实例详情页，点击上方标签栏的 **Networking（网络）**，找到 **IPv4 Firewall**，点击 **+ Add rule** 新增两条入站规则（来源 IP 均保持默认的 **Anywhere IPv4 / `0.0.0.0/0`**，同时保留原有的 `22` 和 `80` 端口）：

| 用途         | Application | Protocol | 端口             | 说明                                              |
| :----------- | :---------- | :------- | :--------------- | :------------------------------------------------ |
| **服务入口** | HTTPS       | TCP      | `443`            | VLESS + REALITY 加密传输端口                     |
| **面板后台** | Custom      | TCP      | `<你的面板端口>` | 例如 `20530`（建议选 10000–60000 之间的随机端口） |

---

## 四、SSH 登录与系统初始化

AWS Lightsail 默认禁用密码登录、仅允许 SSH 密钥登录，安全性较高。

### 1. 本地终端连接服务器（以 Linux 为例）

在实例详情页的 **Connect** 标签下找到 **Download default key** 下载 `.pem` 私钥文件，然后在本地终端执行：

```bash
chmod 600 ~/Downloads/LightsailDefaultKey-ap-northeast-1.pem
ssh -i ~/Downloads/LightsailDefaultKey-ap-northeast-1.pem admin@<你的服务器IP>
```

### 2. 验证日本 IP 归属并开启 BBR 加速

连上服务器后，切换到 `root` 权限，确认 IP 归属地为日本（`JP`），并开启 Linux 内核自带的 BBR 拥塞控制：

```bash
sudo -i
apt update -y && apt install -y curl
curl -s https://ipinfo.io

echo "net.core.default_qdisc=fq" >> /etc/sysctl.conf
echo "net.ipv4.tcp_congestion_control=bbr" >> /etc/sysctl.conf
sysctl -p
```

看到输出 `net.ipv4.tcp_congestion_control = bbr` 即表示 BBR 已生效。

---

## 五、安装 3X-UI 面板

运行 [3X-UI 官方安装脚本](https://github.com/MHSanaei/3x-ui/wiki/Installation)：

```bash
bash <(curl -Ls https://raw.githubusercontent.com/mhsanaei/3x-ui/master/install.sh)
```

安装过程中按提示依次选择：

1. **数据库选择**：输入 `1` 选择默认的 **SQLite**。
2. **自定义面板端口**：输入 `y`，填入前面在 Lightsail 防火墙放行的 `<你的面板端口>`。
3. **SSL 证书配置**：选择 `2`（`Let's Encrypt for IP Address`），确认公网 IPv4 正确后直接回车跳过 IPv6，ACME 监听端口保持默认的 `80`（这样无需域名即可通过 HTTPS 访问后台）。
4. **Fail2ban**：保持默认 `n` 跳过即可。

安装完成后，终端会输出 **Access URL（登录网址）**、**Username** 和 **Password**，务必保存好并在浏览器打开登录（建议登录后在「面板设置」中修改为你自己的强密码）。

---

## 六、配置 VLESS + REALITY 入站与客户端参数

### 1. 添加入站（Inbound）

在 3X-UI 后台左侧进入 **入站列表** → 点击 **添加入站**：

- **基础配置**：
  - **备注**：`Tokyo-AI`
  - **协议**：`vless`
  - **禁用 XTLS flow**：保持关闭
  - **端口**：`443`
- **传输**：保持默认的 `RAW`（即 TCP）。
- **安全**：切换为 **Reality**，按以下参数填写：
  - **uTLS**：`chrome`
  - **目标（Target）**：`dl.google.com:443`（或使用面板内置的「查找目标」筛选支持 TLS 1.3 的站点，避免填入 `https://` 前缀）
  - **SNI**：`dl.google.com`（纯域名，不带端口和协议头）
  - **最小客户端版本**：留空
  - 点击底部的 **获取新密钥（Get New Cert）** 自动生成公钥与私钥。

点击 **创建** 保存入站。

### 2. 添加客户端并导出链接

1. 进入左侧菜单 **客户端（Clients）** → **添加客户端**。
2. 填写 **备注**（如 `pc`），在 **关联入站** 中勾选 `Tokyo-AI`，流控（Flow）选择 `xtls-rprx-vision`，保存。
3. 回到 **入站列表**，点击 `Tokyo-AI` 右侧的 `⋮` → **导出链接**，即可复制 `vless://...` 链接或扫描二维码。

> **兼容性提示**：如果遇到客户端握手被拒或部分客户端无法连接，可在 3X-UI 面板首页将 Xray 核心版本切换至社区广泛验证稳定的版本（如 `v26.7.28`，参考 [3x-ui #6983](https://github.com/MHSanaei/3x-ui/issues/6983)）。

---

## 七、客户端配置（以 Arch Linux 为例）

### 方式 A：使用 v2rayN（原生 Xray 内核）

1. 通过 AUR 安装 [v2rayn-bin](https://aur.archlinux.org/packages/v2rayn-bin)：
   ```bash
   yay -S v2rayn-bin
   ```
2. 打开 v2rayN，按 `Ctrl+V` 直接粘贴导出的 `vless://...` 链接，将其设为活动配置。
3. 点击工具栏闪电图标测试链路连通性与延迟，按需开启本地分流规则（如本地与国内常见网段直连）。

### 方式 B：使用 Clash Verge Rev（Mihomo 内核）

1. 通过 AUR 安装 [clash-verge-rev-bin](https://aur.archlinux.org/packages/clash-verge-rev-bin)：
   ```bash
   yay -S clash-verge-rev-bin
   ```
2. 在 **配置（Profiles）** 中新建一个 **Local（本地）** 配置，右键编辑文件并粘贴以下模板（将 `<...>` 替换为导出链接中的对应参数）：

```yaml
mixed-port: 7897
allow-lan: false
mode: rule
log-level: info

proxies:
  - name: "Tokyo-AI"
    type: vless
    server: <你的服务器IP>
    port: 443
    uuid: <你的UUID>
    network: tcp
    tls: true
    udp: true
    flow: xtls-rprx-vision
    servername: dl.google.com
    reality-opts:
      public-key: <你的PublicKey>
      short-id: <你的ShortID>
    client-fingerprint: chrome

proxy-groups:
  - name: "Proxy"
    type: select
    proxies:
      - Tokyo-AI
      - DIRECT

rules:
  - GEOIP,LAN,DIRECT
  - GEOIP,CN,DIRECT
  - MATCH,Proxy
```

3. 选中该配置，在 **代理（Proxies）** 页面测速后开启 **系统代理** 即可。

---

## 八、上线后的安全收尾建议

- **关闭后台公网端口**：日常不再频繁调整参数时，可回到 Lightsail 防火墙删除 `<你的面板端口>` 规则（仅保留 `443`、`80`、`22`），降低管理后台暴露在公网被扫描的风险。
- **修改默认密码**：登录 3X-UI 后第一时间在面板设置中更换默认用户名与密码。
- **验证出口 IP**：终端执行 `curl -x http://127.0.0.1:7897 https://ipinfo.io`（端口按所用客户端调整），确认出口为日本东京 IP 即可开始使用。
