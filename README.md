# DSH Meeting Anywhere

> 「我来跟进，周五给结果。」
>
> 周五到了。群里刷出一句「谁接的？当时怎么说的？」

在 DeepSeek Harness（DSH）里打开 **Meeting-Anywhere**，把讨论录下来。散会后，按说话人回听原声，把决定和待办整理成纪要。几天后有人追问，还可以把那场会议的转写带进正在聊的对话。

**[下载 v0.1.8 安装包](https://github.com/lonelycrab888/dsh-meeting-anywhere/releases/download/v0.1.8/dsh-meeting-anywhere-0.1.8.tgz)** · [录下第一场会议](#录下第一场会议)

## 录下第一场会议

`dsh-meeting-anywhere` 支持 DSH `0.2.2-rc.2` 及以上版本的桌面端和 Web 端。

从 `dsh-meeting` 升级时，先卸载旧插件，再安装新包。新插件会重新挂载原来的 **Meeting-Anywhere**，继续使用已有的录音、声纹和会话历史。

1. 在桌面端打开「插件 → 添加插件」，输入安装包的绝对路径并启用。Web 端需要 Node.js 24 或更新版本，通过 CLI 安装和启动。

   ```sh
   dsh plugin --profile web add /absolute/path/to/dsh-meeting-anywhere-0.1.8.tgz
   dsh web
   ```

2. 从左侧打开自动创建的 **Meeting-Anywhere**。在「录音处理」中选择「区分说话人并转写」或「仅区分说话人」。默认区分并转写，复用「设置 → 模型 → DeepSeek」里的官方 API Key。
3. 点击「新建会议会话」，打开输入框上方的「录音转写」，允许访问麦克风并开始录音。Web 页面需通过 localhost 或 HTTPS 打开。停录并处理完成后，从「录音档案」进入详情。

## 散会后，把原话找回来

### 找到那一句

从录音详情试听各位说话人的发言片段，对照带时间的转写确认原话。你可以补上说话人的名字，给录音改名，或下载音频和转写。留空保存录音名称可恢复按录音时间显示。

### 给没到场的人一份纪要

打开一条有转写的录音，点击「生成总结报告」。DSH 会在 **Meeting-Anywhere** 新开一个标准 Agent 会话，用该会话的模型整理会议概览、主要讨论、决定、待办和待确认事项。报告自动存入档案，可查看、下载为 Markdown 或重新生成。点「打开总结对话」可查看报告的生成过程。

### 顺着原话追问

在普通对话或会议会话里打开「引用会议转写」，选一条录音，点击「引用到当前草稿」，接着输入想问的问题。

支持 MCP 管理的 DSH 配置会自动注册本地只读服务 `dsh_meeting_anywhere`。它可以按名称和日期列出录音、按关键词搜索发言，以及分页读取转写。

> 查一下上周的产品例会。谁答应周五前给结果？请附上发言时间。

## 录音怎样处理

麦克风音频每 30 秒保存一段 WAV，停录时保存最后一段。停录后合并音频，由本地 sherpa-onnx 区分说话人。「区分说话人并转写」会把音频按时间段提交给 DeepSeek ASR，每次 ASR 请求最多 120 秒。「仅区分说话人」模式下，区分发言和匹配声纹都在本机完成。 [DeepSeek ASR 文档](https://api-docs.deepseek.com/zh-cn/guides/asr/)

「实时转写」默认关闭。在转写模式下开启它，录音时每 30 秒额外调用一次 ASR，用于显示文字预览。正式稿在停录后按说话人生成。处理失败时，可从档案「重试处理」或改用「仅区分说话人」。

本地区分使用 `sherpa-onnx-node`、Pyannote 和 ERes2Net。首次使用会下载并校验约 47 MB 的模型，也可在侧栏提前准备。解包模型需要系统 `tar`。 [sherpa-onnx 说话人区分示例](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md#speaker-diarization)

## 记住熟悉的声音

在录音详情中试听「说话人 1」等发言，填入姓名后保存。可用的单人发言达到 3 秒时，还可以勾选「记住声纹」。同一工作区以后匹配到这个声纹时，会自动显示姓名。发言较短时，也可以只为这次录音标注姓名。

从左侧 **Meeting-Anywhere** 入口打开「说话人声纹」，可以导入 3–30 秒的清晰单人音频、替换同名样本或移除已有声纹。知道有几个人参会时，可设置下一次录音的「预计说话人数」。请使用有权处理的音频样本。说话人标签交互参考了 Plaud。 [Plaud 说话人标签](https://support.plaud.ai/hc/en-us/articles/54934400679065-Auto-speaker-labeling)

## 本地档案

工作区位于 `$DSH_HOME/Meeting-Anywhere`，未设置 `DSH_HOME` 时使用 `~/.dsh/Meeting-Anywhere`。录音以开始时的浏览器时区归档，跨过午夜也归在开始的日期。档案以 ISO 格式保存 UTC 起止时间，并记录原时区。

```text
Meeting-Anywhere/
  Recordings/
    YYYY-MM-DD/
      YYYY-MM-DD_HHMMSS_唯一编号/
        segments/             原始 30 秒 WAV
        recording.wav         合并音频
        meeting.json          录音信息、说话人、转写和报告
        transcript.txt        可读转写稿
  .dsh-meeting/
    settings.json             录音设置和声纹
    models/                   本地模型
```

超过单个 WAV 的容量时，合并音频会分卷保存。原始片段与合并音频都会占用磁盘空间。如果中途关闭窗口，已写入主机的片段可以从档案继续处理。

录音、处理和报告生成结束后，可以在「录音档案 → 档案设置」逐条勾选或点击「全选当前列表」，再点击「清空所选」并确认。清空会删除选中录音的音频、原始片段、转写和档案内的报告。总结对话可在 DSH 会话列表单独管理。

卸载插件会移除工作区在 DSH 中的登记。磁盘上的工作区、录音与会话历史会保留，重新启用插件后可继续访问。

## 开发与打包

仓库包含 0.1.8 的可运行 JavaScript。`npm test` 检查发布文件与 JavaScript 语法，`npm run pack:release` 将安装包生成到本地 `dist/`。

```sh
npm test
npm run pack:release
```
