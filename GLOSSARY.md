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
云剪贴板里一个相互隔离的剪贴板，持有其 Board Key 的任何人都能读写；长时间无活动会被删除。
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

## Cursors

**Canvas**:
由一个 Canvas Key 标识的共享画布，任意多个 Participant 可同时在其中看到彼此的光标；Lab 不保存其中的任何东西，所有人离开后即为空，Canvas Key 仍可再次使用。
_Avoid_: room, space, board, 房间

**Canvas Key**:
标识并授权进入一个 Canvas 的不可猜测的长随机码，只在持有者之间传递，Lab 本身不知道它；知道它就能进入该 Canvas 并在其中可见。
_Avoid_: token, password, 房间码

**Participant**:
Canvas 中的一个匿名在场者，进入时被随机赋予颜色和短名，离开即消失，不跨访问保留。
_Avoid_: peer, user, visitor, 玩家

**Trail**:
Participant 光标移动时留下的、几秒后淡出的轨迹；只存在于当下，晚到的 Participant 看不到之前的 Trail。
_Avoid_: stroke, path, 笔画

## Visibility

**Owner**:
Lab 的唯一主人，也是唯一能登录的人；已登录即 Owner。
_Avoid_: admin, user, 管理员

**Private**:
只有 Owner 能访问、使用其数据的 Entry；只限制访问，不意味着源码保密。
_Avoid_: hidden, internal, 受保护

**Unlisted**:
可通过 URL 访问、但不出现在首页列表中的状态。
_Avoid_: draft, 草稿
