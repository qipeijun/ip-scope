# IP 观测台

基于 `api.ipapi.is` 的公网 IP / ASN 可视化查询页面。

## 本地运行

```bash
python3 -m http.server 4173
```

浏览器访问 `http://localhost:4173`。

页面直接从浏览器请求 `https://api.ipapi.is/`，地图数据由 OpenStreetMap 提供。
