# KOOK Lite Patch

适用于 Windows x64 的非官方 KOOK 精简补丁，按代码特征定位修改目标，支持备份和回滚。

## 精简内容

- **广告**：过滤已识别的第三方广告、频道横幅、发现页推广和活动弹窗。
- **合作组件**：停用迅游加速器、GGPlay 和虚贝租号入口，隐藏顺网云电脑推广。
- **统计与诊断**：停用已识别的 Xlog、百度统计、QuickTracking 和 Sentry 离线重试。
- **隐私**：跳过独立硬件画像，减少游戏、音乐及进程活动上报。
- **界面**：精简发现页菜单，启动时可自动进入首个服务器。
- **更新**：自动版本更新和 Web 热更新默认关闭，可在「设置 → 更新记录」分别开启。

## 使用

1. 从 [Actions](https://github.com/Morpheus799/kook-lite-patch/actions/workflows/build.yml) 最近一次成功构建的 **Artifacts** 下载 `KOOK-Lite-Windows-x64` 并解压。
2. 完全退出 KOOK，运行 `KOOK-Lite.exe` 并选择安装目录。
3. 选 `2` 查看报告并确认应用，选 `4` 可恢复首次打补丁前的状态。

客户端升级后需重新运行补丁，新版本兼容性以扫描和实际使用为准。

## 本地构建

Windows x64 · Node.js 26.12.0

```powershell
npm ci
npm test
npm run build
```
