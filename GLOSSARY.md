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
