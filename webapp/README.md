# Joplin Web Notes

只读的浏览器备忘录查看器，使用三栏布局，从 WebDAV 拉取 Joplin 笔记和文件夹，并支持 Joplin E2EE 解密。

## 启动

从仓库根目录运行：

```bash
cd webapp
python3 -m http.server 4173
```

打开 `http://localhost:4173`，在“同步设置”中填写 WebDAV 地址和凭据，然后连接并拉取。

## 只读与加密

应用只发送 WebDAV `PROPFIND` 和 `GET` 请求；请求层会拒绝其他 HTTP 方法。界面没有编辑、新建、置顶或删除操作。笔记按批次只读拉取，每批最多 20 个同步条目；列表滚动接近底部时才加载下一批，首屏未填满时会自动补载。已加载内容增量缓存到浏览器，不会向 WebDAV 写入笔记、主密钥或同步信息。空 WebDAV 目录保持为空。

对启用了 Joplin E2EE 的目录，输入主密钥密码即可解密；密码只保留在当前页面内。浏览器 `localStorage` 中缓存的是已解密内容。附件、标签、分享及其他 Joplin 项目类型尚未支持。WebDAV 服务需允许来自网页来源的 CORS `GET` 和 `PROPFIND` 请求及 `Authorization`、`Depth` 请求头；远程访问请使用 HTTPS。
