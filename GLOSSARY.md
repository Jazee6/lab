# Lab

一个个人站点，用来放试验性页面和小工具。

## Language

**Entry**:
Lab 中的一个条目，是 Experiment 或 Tool 二者之一的统称。
_Avoid_: item, page, project, exhibit

**Lab**:
整个站点本身，是所有 Entry 的容器。
_Avoid_: 站点, playground, sandbox

**Experiment**:
一个试验性页面，随时可能被修改、重写或删除，不承诺 URL 或行为稳定。
_Avoid_: demo, prototype, 试验页

**Tool**:
一个承诺长期可用的小工具页面；一旦公开，URL 与核心行为保持稳定，且不再转回 Private。
_Avoid_: utility, app, 小程序

**Promotion**:
把一个 Experiment 转为 Tool 的动作；同一个东西，slug 不变。
_Avoid_: 升级, graduate, release

**Slug**:
Entry 在 Lab 内全局唯一的短名，决定它的 URL。
_Avoid_: id, name, path

## Clipboard

**Board**:
云剪贴板里一个相互隔离的剪贴板，中文界面上称为「剪贴板」，持有其 Board Key 的任何人都能读写；长时间无活动会被删除。
_Avoid_: room, 房间, channel, 板子

**Board Key**:
标识并授权访问一个 Board 的不可猜测的长随机码，只在持有者的设备之间传递，Lab 本身不知道它；知道它就等于拥有该 Board，丢失它就无法再读取该 Board。
_Avoid_: token, password, 房间码

**Clip**:
Board 中的一条纯文本记录，按写入时间排列；Board 只保留最近的若干条。
_Avoid_: item, entry, paste, 片段

## Drop

**Session**:
由一个 Session Key 标识的长期配对位，任何时刻最多容纳两个 Peer；可以反复使用，Lab 不保存其中传过的任何东西。
_Avoid_: room, line, 房间, 通话

**Session Key**:
标识并授权进入一个 Session 的不可猜测的长随机码，只在持有者之间传递，Lab 本身不知道它；知道它就能进入该 Session。
_Avoid_: token, password, 配对码

**Peer**:
Session 中的一台设备，可以向另一个 Peer 发起 Transfer，也可以接收 Transfer。
_Avoid_: client, device, 对端

**Connection**:
两个 Peer 同时在线并已直接（或经中继）连通的一段时间；任一方离开即结束，Session 仍在。
_Avoid_: session, link, 连线

**Safety Code**:
一个 Connection 期间两个 Peer 上同时显示的一串短数字；两边一致，才说明双方连上的是彼此，而不是别的持有 Session Key 的人或中间人。
_Avoid_: 验证码, PIN, 配对码, fingerprint

**Transfer**:
一个文件或一个文件夹从一个 Peer 到另一个 Peer 的一次传输，须经接收方确认后才开始；Connection 中断时暂停，重连后从断点继续，任一方离开页面则作废。
_Avoid_: upload, send, job, 任务

## Built-in AI

**Capability**:
浏览器内置模型对外提供的一种能力（如 Prompt、Writer、Translator），在 Built-in AI 中各占一个视图，由浏览器在本机运行。
_Avoid_: API, tool, feature, 模式, 工具

**Conversation**:
与本机模型的一段多轮对话，连同附件保存在本机，可随时恢复继续；Built-in AI 的 Prompt Capability 与 Local AI 的对话 Task 各自保存自己的 Conversation。
_Avoid_: chat, thread, session, 会话

## Local AI

**Task**:
Local AI 中的一类工作（对话、OCR、语音识别、语音合成、图像生成），各占一个视图；一个 Task 下可以有多个 Model 供选择。区别于 Built-in AI 的 Capability，后者由浏览器提供。
_Avoid_: capability, mode, pipeline, 模式, 功能

**Model**:
Local AI 精选清单中的一个模型，由页面自己下载并在本机运行，下载一次后缓存在本机；每个 Model 只属于一个 Task，即使它本身还能做别的事。区别于 Built-in AI 中由浏览器提供的模型。
_Avoid_: checkpoint, weights, 权重

## Image Editor

**Edit**:
一张图在 Image Editor 中的全部工作：原图，加上作用在它上面的几何变换、Adjustment、Redaction 与 Annotation；原图始终不变，导出时才合成。
_Avoid_: project, document, 草稿, 工程

**Adjustment**:
一项可单独调节的调色参数（如曝光、色温、锐化），随时可改回。
_Avoid_: filter, effect, 参数, 效果

**Look**:
一组 Adjustment 取值的命名组合，界面上称为「滤镜」；套用后各项仍可单独微调。区别于 Image Compressor 中决定压缩质量的 Preset。
_Avoid_: filter, preset, 预设

**Annotation**:
叠加在图上、导出前可再选中修改的元素：文字、箭头、矩形、椭圆、画笔或 Watermark；固定在原图像素上，随几何变换一起变换。
_Avoid_: markup, shape, layer, 标记, 图层

**Watermark**:
平铺在整张图上的文字 Annotation。
_Avoid_: stamp, logo, 印章

**Redaction**:
用马赛克或模糊遮住的一块区域；导出后被遮住的原像素不可恢复，因此不算 Annotation。
_Avoid_: mask, blur, censor, 遮罩, 涂抹

## Canyon Glider

**Canyon**:
由一个种子唯一决定的无尽峡谷；种子相同，任何人看到的都是同一条。
_Avoid_: map, level, world, 地图, 关卡

**Daily Canyon**:
以 UTC 日期为种子的 Canyon，当天所有人飞同一条；只有它有 Leaderboard。
_Avoid_: daily challenge, 每日挑战

**Flight**:
在一条 Canyon 中从起飞到撞毁的一次飞行，得到一个分数。
_Avoid_: run, game, session, round, 一局

**Stretch**:
Canyon 中首尾相接的一段，界面上称为「谷段」；分为开阔段、窄缝、岩洞和瀑布几种，决定这一段的宽窄与落差。
_Avoid_: section, zone, biome, 区域, 关卡

**Landmark**:
立在 Stretch 中、需要绕开或穿过的单个障碍，界面上称为「地标」，如石拱、石柱、石门、卡石、石桥；瀑布和岩洞是 Stretch，不是 Landmark。
_Avoid_: obstacle, prop, 障碍物

**Weather**:
由种子决定的一套时段、光照与天气，一条 Canyon 从头到尾只有一种；只影响画面和声音，不影响飞行。
_Avoid_: theme, skin, 主题, 场景

**Proximity**:
翼尖贴近岩壁时累积、离开后回落的倍率，界面上称为「贴壁倍率」；既放大得分，也给滑翔机推力。
_Avoid_: combo, multiplier, 连击

**Recording**:
一次 Flight 的全部操作输入，足以完整重现这次 Flight，Lab 据此自行算出分数。
_Avoid_: replay, log, 回放

**Callsign**:
飞行者在 Leaderboard 上的署名，由 Lab 的词表随机组合而成，可以换一个，但不能自己输入。
_Avoid_: nickname, username, 昵称

**Leaderboard**:
一条 Daily Canyon 的公开排名，每位飞行者只计最高分。
_Avoid_: ranking, scoreboard, 总榜

## Visibility

**Owner**:
Lab 的唯一主人，也是唯一能登录的人；已登录即 Owner。
_Avoid_: admin, user, 管理员

**Private**:
只有 Owner 能访问、使用其数据的 Entry；只限制访问，不意味着源码保密。
_Avoid_: hidden, internal, 受保护

**Unlisted**:
只能通过 URL 直接访问的状态：不出现在首页列表，也不对搜索引擎和 AI 公开（不被收录、不进入任何站点索引）。
_Avoid_: draft, 草稿
