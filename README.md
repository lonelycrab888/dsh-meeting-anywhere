# DSH Meeting Anywhere

> 「我来跟进，周五给结果。」
>
> 周五到了。群里刷出一句「谁接的？当时怎么说的？」

在 DeepSeek Harness（DSH）里打开 **Meeting-Anywhere**，把讨论录下来。散会后，按说话人回听原声，把决定和待办整理成纪要。几天后有人追问，还可以把那场会议的转写带进正在聊的对话。

## 录下第一场会议

`dsh-meeting-anywhere` 0.2.7 适用于 DSH `0.3.0-rc.1` 及以上版本的桌面端和 Web 端。如果还在用 DSH 0.2.x，请先升级 DSH。

v0.2.7 同时兼容 DSH 0.3 和 0.4 的工作区接口。使用同名安装包升级时，原来的录音、声纹和设置无需迁移。

从 `dsh-meeting` 升级时，先卸载旧插件，再安装新包。新插件会重新挂载原来的 **Meeting-Anywhere**，继续使用已有的录音、声纹和会话历史。

1. 在桌面端打开「插件 → 添加插件」，输入安装包的绝对路径并启用。Web 端需要 Node.js 24 或更新版本，通过 CLI 安装和启动。

   ```sh
   dsh plugin --profile web add /absolute/path/to/dsh-meeting-anywhere-0.2.7.tgz
   dsh web
   ```

2. 从左侧工作区列表上方打开 **Meeting-Anywhere**。在「录音处理」中选择「区分说话人并转写」或「仅区分说话人」。默认区分并转写，使用 DeepSeek 官方 ASR。窄屏下点击页首的设置图标，即可跳到录音设置。
3. 点击「新建会议会话」，打开输入框上方的「录音转写」，允许访问麦克风并开始录音。Web 页面需通过 localhost 或 HTTPS 打开。停录并处理完成后，从「录音档案」进入详情。

## 设置转写服务和总结模型

打开 **Meeting-Anywhere → 模型与服务**，可以分别选择把录音转成文字的服务，以及根据转写撰写纪要的模型。

- 使用 DeepSeek 官方 ASR 时，在 DSH「设置 → 模型 → DeepSeek」中填写官方 API Key。插件通过 DSH 鉴权服务读取密钥，只有配置的 API 地址与官方转写服务同源时才能共用该密钥。
- 在「语音转写服务（ASR）」选择「自定义 ASR」，输入 DSH 主机可以访问的完整转写端点，例如 `http://127.0.0.1:8000/v1/audio/transcriptions`。按服务要求填写模型 ID 和 Key，再点击「保存转写服务」。实时预览、停录后的转写和导入录音都会使用所选服务。
- 自定义端点须接受 `multipart/form-data` 格式的 HTTP POST 请求。插件通过 `file` 字段发送 WAV，填写模型 ID 时会附上 `model` 字段。服务应返回带 `text` 字符串的 JSON 对象，例如 `{"text":"会议开始"}`。需要鉴权时，插件以 Bearer 方式发送 Key。免鉴权服务可留空。Key 保存在 DSH 凭据库，设置页只显示保存状态。更换端点后，按新服务的要求重新填写 Key。
- 在「总结模型」选择 DSH 已配置的供应商和模型 ID，选择会自动保存，并在下次生成或重新生成报告时生效。添加 Custom model API 后，可点击「刷新模型列表」。选择「跟随 DSH 默认模型」即可使用普通会话的默认模型。

## 导入已有录音

手机里已有会议录音时，点击 **Meeting-Anywhere** 页首的「上传录音」，选择音频文件。插件按导入时的本地日期归档，用文件名作为录音标题。你可以在详情页改名。

导入沿用当前的「录音处理」和「预计说话人数」设置。「仅区分说话人」在 DSH 主机本地处理。选择「区分说话人并转写」后，还会调用所选的 ASR 服务，完成后可引用转写或生成总结。

单个上传文件上限为 4 GiB。16 位 PCM WAV 可直接导入。macOS 主机可用系统解码器读取 M4A、MP3 等格式，其他编码可通过 DSH 主机 `PATH` 中的 FFmpeg 解码。导入后的音频以 16 kHz 单声道 WAV 保存。如果转换后的音频超过 WAV 的 4 GiB 容量，请分段导入。

## 散会后，把原话找回来

### 找到那一句

在「录音档案」中打开一场会议，找到「会议转写稿」。切到「对话」，按发言顺序和时间戳找到那句「我来跟进」，再试听发言片段，确认是谁接下了任务。切到「纯文本」，就能选中并复制整篇转写。

录音详情还会列出说话人数和发言段数。你可以补上说话人的名字，给录音改名，或下载音频和转写。留空保存录音名称可恢复按录音时间显示。

### 给没到场的人一份纪要

打开一条有转写的录音，点击「生成总结报告」。DSH 会在 **Meeting-Anywhere** 新开一个标准 Agent 会话，用「总结模型」设置指定的模型整理会议概览、主要讨论、决定、待办和待确认事项。报告自动存入档案，可查看、下载为 Markdown 或重新生成。点「打开总结对话」可查看报告的生成过程。

### 顺着原话追问

在普通对话或会议会话里打开「引用会议转写」，选一条录音，点击「引用到当前草稿」，接着输入想问的问题。

支持 MCP 管理的 DSH 配置会自动注册本地只读服务 `dsh_meeting_anywhere`。它可以按名称和日期列出录音、按关键词搜索发言，以及分页读取转写。

> 查一下上周的产品例会。谁答应周五前给结果？请附上发言时间。

## 录音怎样处理

麦克风音频每 30 秒保存一段 WAV，录音过程中，本地 sherpa-onnx 会在后台分窗区分说话人。停录时保存最后一段并合并音频，复用已完成的分析，补齐尾段或中断的窗口。「区分说话人并转写」会把音频分段提交给所选的 ASR 服务，每段最长 120 秒。「仅区分说话人」模式下，区分发言和匹配声纹都在本机完成。 [DeepSeek ASR 文档](https://api-docs.deepseek.com/zh-cn/guides/asr/)

「实时转写」默认关闭。在转写模式下开启它，录音时每 30 秒额外调用一次 ASR，用于显示文字预览。正式稿在停录后按说话人生成。处理失败时，可从档案「重试处理」或改用「仅区分说话人」。

### 会前准备说话人模型

打开 **Meeting-Anywhere → 录音设置 → 本地说话人模型**，点击「准备模型」，可以在开会前下载 Pyannote 分段模型和 ERes2Net 声纹模型。首次使用说话人功能时，插件也会自动准备这两个模型，总下载量约 47 MB。准备好后，`sherpa-onnx-node` 会在 DSH 主机上区分说话人、匹配声纹。 [sherpa-onnx 说话人区分示例](https://github.com/k2-fsa/sherpa-onnx/blob/master/nodejs-addon-examples/README.md#speaker-diarization)

设置页会显示正在下载哪个模型、使用哪个来源。插件先尝试 GitHub Releases，遇到连接或校验失败、连续 20 秒收不到数据时，会按下表顺序切换备用源。GitHub 的分段模型需要系统 `tar` 解包，表中的链接均提供可直接使用的 ONNX 文件。

| 模型 | 备用下载源（依次尝试） | 保存时使用的文件名 |
| --- | --- | --- |
| Pyannote 分段模型 | [ModelScope](https://modelscope.cn/models/pengzhendong/sherpa-onnx-pyannote-segmentation-3-0/resolve/8a675ffbb56eed3748a7b9ca0f2b28efbb15ffeb/model.onnx) → [HF-Mirror](https://hf-mirror.com/csukuangfj/sherpa-onnx-pyannote-segmentation-3-0/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0/model.onnx) | `pyannote-segmentation-3.0.onnx` |
| ERes2Net 声纹模型 | [ModelScope](https://modelscope.cn/models/fuyuantech/sherpa-onnx-diarization/resolve/41df6df13f372149cc38a7cfbbc1dcfae6b70c50/3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx) → [GH-Proxy](https://gh-proxy.com/https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx) → [HF-Mirror](https://hf-mirror.com/csukuangfj/speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx) | `speaker-eres2net.onnx` |

**离线准备**时，在联网设备上从表中各下载一个模型，按对应文件名放入 DSH 主机的 `Meeting-Anywhere/.dsh-meeting/models/`，再点击「准备模型」。插件逐个检查文件大小和 SHA-256，重试时只下载缺失或损坏的模型。

## 记住熟悉的声音

在录音详情中试听「说话人 1」等发言，填入姓名后保存。可用的单人发言达到 3 秒时，还可以勾选「记住声纹」。同一工作区以后匹配到这个声纹时，会自动显示姓名。发言较短时，也可以只为这次录音标注姓名。

从左侧 **Meeting-Anywhere** 入口打开「说话人声纹」，可以导入 3–30 秒的清晰单人音频、替换同名样本或移除已有声纹。知道有几个人参会时，可设置下一次录音的「预计说话人数」，限制整场录音自动创建的说话人数量。请使用有权处理的音频样本。说话人标签交互参考了 Plaud。 [Plaud 说话人标签](https://support.plaud.ai/hc/en-us/articles/54934400679065-Auto-speaker-labeling)

新会议每积累约 5 分钟的录音和随后 5 秒的语音，就可以开始分析这一窗口。录音面板会显示已分析到的时间、说话人编号和匹配到的姓名。关闭实时转写时，也能查看这些信息。整场会议按时间顺序匹配说话人，声纹证据不足的发言标为「待确认说话人」。

窗口分析结果和开录时的声纹快照暂存在本次录音的本地目录中。完整说话人时间线写入后，插件会自动清理这些临时文件。

### 重新区分录音的说话人

保有合并 WAV 和说话人时间线的录音，可在详情页点击「重新区分说话人」。插件使用当前声纹档案重新判断发言归属。遇到多个分析窗口时，最多同时处理两个，再按时间顺序确定说话人，保留原有转写文字、时间戳和人工标注的姓名。一句原话跨越多位说话人且归属不清时，会标为「待确认说话人」。如需让已有报告反映新的说话人归属，可点击重新生成报告。

## 本地档案

**Meeting-Anywhere** 页首会显示录音总数和累计时长。点击「工作区目录」可查看 DSH 主机上的保存路径。工作区位于 `$DSH_HOME/Meeting-Anywhere`，未设置 `DSH_HOME` 时使用 `~/.dsh/Meeting-Anywhere`。

麦克风录音以开始时的浏览器时区归档，跨过午夜也归在开始的日期。档案以 ISO 格式保存 UTC 起止时间，并记录原时区。

```text
Meeting-Anywhere/
  Recordings/
    YYYY-MM-DD/
      YYYY-MM-DD_HHMMSS_唯一编号/
        segments/             麦克风录音的原始 30 秒 WAV
        recording.wav         合并或导入后的音频
        meeting.json          录音信息、说话人、转写和报告
        transcript.txt        可读转写稿
  .dsh-meeting/
    settings.json             录音设置和声纹
    models/                   本地模型
```

麦克风录音超过单个 WAV 的容量时，合并音频会分卷保存。原始片段与合并音频都会占用磁盘空间。如果中途关闭窗口，已写入主机的片段可以从档案继续处理。

录音、处理和报告生成结束后，可以在「录音档案 → 档案设置」逐条勾选或点击「全选当前列表」，再点击「清空所选」并确认。清空会删除选中录音的音频、原始片段、转写和档案内的报告。总结对话可在 DSH 会话列表单独管理。

卸载插件会移除工作区在 DSH 中的登记。磁盘上的工作区、录音与会话历史会保留，重新启用插件后可继续访问。

## 开发与打包

仓库包含 0.2.7 的可运行 JavaScript。`npm test` 检查发布文件与 JavaScript 语法，`npm run pack:release` 将安装包生成到本地 `dist/`。

```sh
npm test
npm run pack:release
```
