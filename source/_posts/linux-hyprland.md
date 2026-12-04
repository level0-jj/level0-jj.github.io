---
title: My Archlinux :我的linux桌面
date: 2026-12-04 20:39:23
tags: [Arch Linux, Hyprland, Linux桌面, 美化]
categories: [系统折腾]
---

## 前言

装上Linux的第一件事当然是美化了（？），人果然还是视觉动物，本人在桌面的美化上花费了很多时间，前前后后大概修整了2-3个月。接下来介绍一下

在 Linux 下折腾桌面，最吸引人的地方在于**每一个像素和每一条工作流都可以按自己的习惯定制**。

我的主力系统是 **Arch Linux + Hyprland (Wayland)**，整套桌面围绕三个目标来搭：

1. **视觉统一且省心**：用 **Matugen** 根据壁纸自动取色，联动桌面壳、终端、提示符、系统信息面板和锁屏，换一张壁纸就能整套换肤；同时在终端调色板上保留高对比度的底色约束，保证语法高亮永远清晰可读。
2. **现代桌面壳 + 模块化配置**：顶栏、控制中心、通知、启动器、剪贴板和 OSD 统一交给基于 Quickshell 的 **DMS（DankMaterialShell）**；Hyprland 本身（`0.57.2`）采用 **Lua 模块化配置**，把环境、外观、窗口规则与快捷键彻底解耦。
3. **笔记本双显卡与日常可用性**：针对 `2560×1600` 高分屏、AMD + NVIDIA 独显硬件解码、XWayland 缩放模糊、中文输入法以及滚动更新的安全性，都做了工程化的处理。

![桌面总览：Arch Linux + Hyprland + DMS + Kitty](Screenshot.png)

---

## 一、软硬件环境与整体架构

### 1. 基础环境一览

| 项目                   | 配置 / 版本                                                                | 说明                                                        |
| :--------------------- | :------------------------------------------------------------------------- | :---------------------------------------------------------- |
| **操作系统**           | Arch Linux x86_64                                                          | Btrfs 根分区 + `snapper` 自动快照                           |
| **内核**               | `Linux 6.18.66-1-lts`                                                      | 选用 LTS 内核兼顾滚动更新稳定性                             |
| **CPU / GPU**          | AMD Ryzen 9 8945HX + NVIDIA RTX 5060 Laptop                                | 开启 NVIDIA NVDEC 硬件视频解码                              |
| **显示器**             | `eDP-1` `2560×1600`（缩放 `1.6`）                                          | 默认 60Hz 省电，快捷键一键切换 240Hz + VRR                  |
| **窗口管理器**         | `Hyprland 0.57.2` (Wayland)                                                | 模块化 Lua 配置（`hyprland.lua`）                           |
| **桌面壳（Shell）**    | DMS（DankMaterialShell / Quickshell）                                      | 顶栏、启动器、控制中心、通知、剪贴板、OSD                   |
| **备用启动器**         | `Fuzzel`                                                                   | 轻量 dmenu 模式，用于快捷键速查与工作区列表                 |
| **终端 & Shell**       | `Kitty 0.51.1` + `Zsh 5.9.2` + `Starship`                                  | 现代 CLI 替换链 + 历史/目录增强                             |
| **动态取色**           | `Matugen`（`scheme-tonal-spot`）                                           | 从壁纸取色同步到全部桌面组件                                |
| **字体 / 图标 / 光标** | `Inter` / `JetBrainsMono Nerd Font` / `Papirus-Dark` / `Bibata-Modern-Ice` | GTK (`adw-gtk3-dark`) 与 Qt (`qt6ct` + `kvantum-dark`) 统一 |

### 2. 桌面组件协作关系

整套环境并没有堆砌过多零散的后台进程，而是以 **Hyprland** 管窗口与手势、**DMS** 管桌面交互外壳、**Matugen** 做色彩中枢：

- **常驻开机自启**（由 `conf/env.lua` 在 `hyprland.start` 事件中拉起）：
  - `dms run -d`：桌面壳本体
  - `wl-paste --watch cliphist store`：文本与图片剪贴板历史守护
  - `hypridle` + `/usr/lib/hyprpolkitagent/hyprpolkitagent`：空闲锁屏与 GUI 提权代理
  - `fcitx5 -d --replace`：中文输入法（搭配 Rime）
  - `hyprpm reload`：加载插件（如工作区总览）

---

## 二、Hyprland 0.57 模块化 Lua 配置

相比把所有配置塞进一个几百行的 `hyprland.conf`，Hyprland 的 Lua 入口让结构清晰了很多。我的主入口 `~/.config/hypr/hyprland.lua` 只有 20 行：

```lua
-- Matugen 壁纸动态调色板（缺省回退 Velvet Noir）
local ok, palette = pcall(require, "colors")
local colors = ok and palette or {
	accent = "rgba(b48effee)",
	accent2 = "rgba(7dd3c8ee)",
	error = "rgba(f28b7dee)",
}

require("conf.env")
require("conf.look").setup(colors)
require("conf.rules")
require("conf.binds")
```

四个子模块各司其职：

1. **`conf/env.lua`（显示、环境变量与自启）**
   - 配置 `eDP-1` 为 `2560x1600@60.00Hz`、`scale = 1.6`，并开启 `xwayland.force_zero_scaling = true` 防止 XWayland 应用被二次缩放拉糊。
   - 统一设置光标（`Bibata-Modern-Ice` `24`）、GTK/Qt 主题与 NVIDIA 硬件解码变量（`LIBVA_DRIVER_NAME=nvidia`、`NVD_BACKEND=direct`）。
2. **`conf/look.lua`（布局、毛玻璃与物理动画）**
   - 主布局使用 `dwindle`（开启 `preserve_split` 和 `smart_resizing`），窗间缝隙 `gaps_in = 4`、`gaps_out = 12`、`rounding = 12`，活动窗口边框采用 Matugen 生成的 `accent -> accent2` 45° 渐变。
   - 装饰层面开启 `8px` 阴影与 3 层高斯模糊（`blur.size = 8`、`passes = 3`、`vibrancy = 0.17`），弹出层和特殊工作区一并参与模糊。
   - 动画结合了 `easeOutQuint` 贝塞尔曲线与 `easy` 弹簧参数（`spring`），窗口弹出和工作区 `slidefade` 切换跟手不拖沓；笔记本触控板开启三指水平滑动切工作区。
3. **`conf/rules.lua`（精细化窗口与图层规则）**
   - 普通 `kitty` 设为温和半透明（聚焦 `0.88` / 非聚焦 `0.80`），而运行 `cava` 音频频谱时强制 `1.0` 不透明且关闭模糊，避免频谱条发虚。
   - 微信、Gradia 截图、音量/亮度弹窗、`nmtui`、`blueman`、`pavucontrol`、`xdg-desktop-portal-gtk` 等辅助窗口全部自动悬浮并居中。
   - 为 `dms` / `quickshell` 与 `launcher`（Fuzzel）图层单独开启 `layer_rule` 毛玻璃。
4. **`conf/binds.lua`（Lua 函数增强快捷键）**
   - 在原生绑定之外，用 Lua 写了几个很顺手的小逻辑：
     - **智能切换悬浮**（`Super + V`）：从平铺切到悬浮时，自动把窗口缩放到当前尺寸的 80%（上限屏幕 70%）并居中，不再遮满整个屏幕。
     - **下拉浮窗终端**（`Super + ~` / `F12`）：检测不到 `dropdown-term` 时自动启动一个干净的 Kitty 放入 `special:term`，已存在则直接显隐切换。
     - **可检索快捷键体系**：所有 `hl.bind` 都写了 `desc` 字段，按下 `Super + /` 即可通过 `hyprctl binds -j` + `fuzzel --dmenu` 实时模糊搜索全部快捷键。

![多窗口平铺实战：左侧 Kitty (btop) + 右上 Thunar + 右下终端毛玻璃](tiling-work.png)

---

## 三、DMS 桌面壳与交互面板

顶栏和桌面交互没有用传统的 `Waybar + Mako + Wlogout` 拼凑，而是直接采用基于 Quickshell 的 **DMS（DankMaterialShell）**，在外观与动画曲线上浑然一体：

- **胶囊式顶栏（Pills + Island）**：
  - **左侧**：应用启动器按钮、工作区切换器、当前聚焦窗口标题、音乐控制。
  - **中间**：音乐组件、时钟与天气，搭配 Island 灵动岛弹出卡片。
  - **右侧**：系统托盘、剪贴板历史、CPU / 内存实时占用、系统更新检测（接入自定义 `sysupdate` 脚本）、通知中心、电量与快捷控制中心入口。
- **高频快捷键直达**（全部通过 `dms ipc call` 触发）：
  - `Super + Space` / `Super + R`：Spotlight 全局启动器（内置二维码 `qrg`、剪贴板 `cb`、电源 `pw`、设置 `?` 等前缀插件）
  - `Super + C`：快捷控制中心（Wi-Fi / 蓝牙 / 音量 / 电源）
  - `Super + Shift + V`：剪贴板历史面板
  - `Super + Alt + W`：壁纸选择与 Matugen 动态取色面板
  - `Super + N` / `Super + Shift + N`：通知中心与勿扰模式

---

## 四、Matugen 动态取色与「Velvet Noir」终端调色板

桌面好看的关键在于**配色统一但不牺牲可读性**。在 `~/.config/matugen/config.toml` 中，我使用 `tonal-spot` 方案把壁纸主色系自动同步到各个组件：

- **Hyprland**：生成 `colors.conf` 和 `colors.lua`，并通过 `hyprctl reload` 热更新边框与 `hyprlock` 锁屏颜色。
- **Starship**：实时替换提示符胶囊的背景与前景 HEX 值。
- **Btop / Fuzzel / Mako / Cava**：保持与桌面一致的圆角和色调。

### 1. Kitty 终端：壁纸跟随 + 高对比度 Velvet Noir

如果把终端 16 色全部交给壁纸自动生成，换到浅粉或低饱和度壁纸时，命令里的路径、报错和 `sudo` 很容易糊成一片。因此我在 `kitty/velvet-theme.conf` 里做了**分离设计**：

- **背景、前景色、光标与选区**跟随 Matugen 从壁纸提取；
- **16 个 ANSI 槽位**固定为高对比度的 **Velvet Noir** 调色板（柔和珊瑚红、薄荷青、暖金、薰衣草紫等），确保无论换什么壁纸，代码和终端高亮都始终清晰。

### 2. Fastfetch 动态渐变脚本（`ff-gen.py`）

为了配合壁纸颜色，我写了一个小脚本 `~/.config/scripts/ff-gen.py`：读取 Matugen 生成的 `colors.lua`，将主色与第三色做 9 阶线性插值渐变，写进 `fastfetch/config.jsonc` 给 Arch ASCII Logo 上色；同时支持用 `ff-logo arch|small|medium|large` 在小型 Arch 标志和 Miku 字符画之间切换。

---

## 五、终端与 CLI 工作流（Kitty + Zsh）

终端体验是日常使用频率最高的部分，这里主要做了减法和效率增强：

- **Kitty 习惯优化**：
  - 初始窗口固定为 `100c × 30c`，刚好完整容纳 Fastfetch 的输出而不折行。
  - 关闭响铃与关闭确认弹窗；使用 `powerline slanted` 顶部标签栏，且 `tab_bar_min_tabs 2`（单标签时隐藏节省空间）。
  - `Ctrl+Shift+T` / `Ctrl+Shift+Enter` 继承当前路径开新标签或分屏，`Alt + 1..9` 秒切标签。
- **Zsh + 现代 CLI 工具链**（`~/.zshrc`）：
  - **提示符**：`Starship` 双行 Powerline 胶囊风格，显示用户、路径、Git 状态、语言版本与时间。
  - **补全与高亮**：`zsh-completions` + `zsh-autosuggestions`（特意把建议文字调亮到 `#9aa3b2`，避免暗色背景看不清）+ `zsh-syntax-highlighting`（映射为 ANSI 语义色以跟随 Kitty 调色板）。
  - **效率三件套**：`fzf`（`Ctrl+R`/`Ctrl+T`）+ `atuin`（历史命令检索）+ `zoxide`（智能目录跳转）。
  - **常用命令替换**：`eza --icons` 替代 `ls/ll/la/lt`，`bat` 替代 `cat`，`btop` 替代 `top`，以及 `mkpy` 函数结合 `uv` + `direnv` 一键初始化 Python 3.12 虚拟环境。

  - **编辑器**：`Neovim`（基于 `LazyVim` 配置），配合 Kitty 半透明毛玻璃与 Velvet Noir 调色板，写代码时既通透又护眼。

![Kitty 终端下的 LazyVim 启动界面与毛玻璃效果](terminal_nvim.png)

---

## 六、笔记本高分屏、截图与系统运维细节

日常拿 Arch 当主力开发和生活系统，除了好看，更看重以下几个稳定顺手的细节：

### 1. HiDPI 与 XWayland 混合缩放（解决微信发糊）

Hyprland 开启 `xwayland.force_zero_scaling = true` 后，原生 Wayland 应用按 `1.6` 倍清晰渲染，而部分 XWayland 应用则需要单独声明缩放因子。比如微信通过 alias 单独注入环境变量：

```bash
alias wechat='QT_SCALE_FACTOR=1.6 QT_SCALE_FACTOR_ROUNDING_POLICY=PassThrough wechat-universal'
```

### 2. 中文输入法（fcitx5 + Rime）防错位

Wayland 原生 GTK 应用通过 `text-input-v3` 协议直接与 `fcitx5` 通信，**不再设置全局 `GTK_IM_MODULE=fcitx`**，只保留 `QT_IM_MODULE=fcitx`、`XMODIFIERS=@im=fcitx` 和 `SDL_IM_MODULE=fcitx`，从根源解决候选框飘移或卡顿问题。

### 3. 一键切换 60Hz / 240Hz + VRR

插电高刷和离电续航都需要兼顾，写了 `~/.config/scripts/refresh-toggle.sh` 绑定到 `Super + Alt + R`：通过 `hyprctl monitors -j` 读取当前刷新率，再用 `hyprctl eval` 动态在 `60Hz` 与 `240Hz + VRR` 之间无缝切换，并弹出 DMS Toast 提示。

### 4. 截图与屏幕取色

| 快捷键                        | 工具链                   | 用途                                  |
| :---------------------------- | :----------------------- | :------------------------------------ |
| `Print` / `Super + Shift + A` | `gradia --screenshot`    | 区域截图 + 图形标注/加圆角阴影        |
| `Super + Shift + X`           | `grim + slurp + wl-copy` | 极速框选直接进剪贴板（附 Toast 提醒） |
| `Super + Shift + C`           | `hyprpicker -a`          | 屏幕像素取色并自动复制色值            |

### 5. 安全滚动更新（`sysupdate`）与体检脚本（`health`）

Arch 滚动更新最怕滚挂后不好回退，因此我写了一个带安全护栏的更新脚本 `~/.config/scripts/sysupdate`（并直接挂载到 DMS 顶栏的更新图标上）：

1. **预检**：检查 `/` 剩余空间是否 `>= 5 GB`、检查 `/var/lib/pacman/db.lck`，列出官方源和 AUR 待更新列表（不自动升级 AUR）。
2. **快照**：升级前调用 `sudo snapper -c root create` 自动创建 `pre-update` Btrfs 快照，创建失败则直接中止升级。
3. **升级与自检**：执行 `sudo pacman -Syu`，结束后自动检查 `dkms status`、失败的 systemd 服务、是否安装了新内核需要重启，以及 `arch-audit` 安全公告，并把完整过程记录到 `~/.local/state/sysupdate/` 日志中。

平时想看机器状态，直接敲 `health`（`~/.config/scripts/health`）就能一页列出内核、内存、电池、Btrfs 空间、Snapper 快照、GPU 温度与显存、蓝牙、Tailscale 和孤儿包情况。

---

## 总结

整套桌面折腾下来，核心经验其实就两点：

- **能用现成外壳统一解决的（比如 DMS 的顶栏、OSD、通知、剪贴板），就不要用七八个互不兼容的小工具硬拼**；
- **把个性化的部分（Hyprland Lua 规则、Matugen 调色板约束、Kitty/Zsh 工作流、Btrfs 更新保护脚本）模块化沉淀下来**，既好看，日常重装或迁移也几乎没有心智负担。
