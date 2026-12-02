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
