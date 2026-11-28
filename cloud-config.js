/* 云服务公开配置 —— 取自 workbuddy_cloud_service 返回的 publicConfig。
   publishableKey 本身不携带任何权限（服务端校验 Origin），可随前端下发。
   endpoint 是当前应用的发布域名，不硬编码猜测、不从 location 推导。 */
window.CZH_CLOUD_CONFIG = {
  endpoint: "https://czh-blog.app.workbuddy.host",
  oauthRelayBaseUrl: "https://www.workbuddy.cn/v2/as/genie-baas/oauth",
  publishableKey: "wbpk_tr9FaWQ1D7aKNYWFGLPeVf_K7Wo28fz2NA3gfxOCHSutdYR63gjvqtq"
};
