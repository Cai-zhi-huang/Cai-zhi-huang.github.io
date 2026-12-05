/* CZH 小站 · 个人博客平台数据层
 * 依赖 cloud-config.js + cloud-auth.js 初始化好的 window.CZHCloud / window.CZHAuth。
 * 所有表访问都走 WorkBuddy Cloud SDK；前端不手写 /.cloud/** 请求。
 */
(function () {
  'use strict';
  if (window.__czhBlogPlatformBooted) return;
  window.__czhBlogPlatformBooted = true;

  var ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
  var WELCOME_TITLE = '欢迎来到我的小博客';
  var WELCOME_TEXT = [
    '你好，这里是我的个人博客。',
    '',
    '你可以在这里写文章、记录想法，然后把链接分享给朋友。',
    '如果这是你第一次使用，试着点右上角「写文章」发布第一篇内容吧。'
  ].join('\n');

  function cloud() {
    return window.CZHCloud || (window.CZHAuth && window.CZHAuth.cloud ? window.CZHAuth.cloud() : null);
  }
  async function ready() {
    if (window.CZHAuth && window.CZHAuth.ready) await window.CZHAuth.ready;
    if (!cloud()) throw new Error('云服务尚未就绪，请刷新页面重试');
  }
  function state() {
    return window.CZHAuth && window.CZHAuth.getState ? window.CZHAuth.getState() : { signedIn: false, uid: '', nickname: '' };
  }
  function requireLogin() {
    if (window.CZHAuth && window.CZHAuth.openLogin) window.CZHAuth.openLogin();
  }
  function rows(res) {
    if (res && res.error) throw res.error;
    return (res && Array.isArray(res.data)) ? res.data : [];
  }
  function one(res) {
    if (res && res.error) throw res.error;
    var d = res && Array.isArray(res.data) ? res.data[0] : res.data;
    return d || null;
  }
  function message(err, fallback) {
    if (err && typeof err.code === 'string') {
      if (err.code === '23505') return '这个地址或内容已经存在，请重试';
      if (err.code === '42501') return '没有权限执行该操作，请确认登录状态';
      if (err.code === '42P01') return '博客数据表尚未创建';
    }
    return (err && err.message) ? err.message : (fallback || '操作失败，请稍后重试');
  }
  function randomSlug() {
    var bytes = new Uint8Array(8);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    var s = 'b';
    for (var j = 0; j < bytes.length; j++) s += ALPHABET[bytes[j] % ALPHABET.length];
    return s;
  }
  function safeTitle(name) {
    var t = String(name || '').trim();
    if (!t) t = '我';
    if (t.length > 46) t = t.slice(0, 46);
    return t + '的小博客';
  }
  function shareSuffix() {
    var sc = new URLSearchParams(location.search).get('sharecode');
    return sc ? '?sharecode=' + encodeURIComponent(sc) : '';
  }
  function blogUrl(slug) {
    return '/u/?b=' + encodeURIComponent(slug) + (shareSuffix() ? '&' + shareSuffix().slice(1) : '');
  }

  async function getMyBlog() {
    await ready();
    var u = state().uid;
    if (!u) return null;
    return one(await cloud().database.from('blogs').select('*').eq('owner_id', u));
  }

  async function createMyBlog() {
    await ready();
    var s = state();
    if (!s.uid) {
      requireLogin();
      return { needLogin: true };
    }
    var existing = await getMyBlog();
    if (existing) return { blog: existing, existed: true };

    var title = safeTitle(s.nickname);
    var lastError = null;
    for (var attempt = 0; attempt < 6; attempt++) {
      var slug = randomSlug();
      var inserted = await cloud().database.from('blogs').insert({
        slug: slug,
        title: title,
        description: '记录生活、想法与灵感的小站'
      }).select();
      var blog = one(inserted);
      if (blog) {
        // 欢迎文章失败不影响博客创建，用户仍可手动写第一篇。
        try {
          await cloud().database.from('blog_posts').insert({
            blog_slug: slug,
            title: WELCOME_TITLE,
            content: WELCOME_TEXT,
            published: true
          });
        } catch (e) {}
        return { blog: blog, existed: false };
      }
      lastError = inserted && inserted.error;
      if (lastError && lastError.code === '23505') {
        // 可能是 slug 撞车，也可能是并发下同一用户已创建；先回查自己的博客。
        var raced = await getMyBlog();
        if (raced) return { blog: raced, existed: true };
        continue;
      }
      if (lastError) throw lastError;
    }
    throw new Error('博客地址生成失败，请重试');
  }

  async function listBlogs(limit) {
    await ready();
    var q = cloud().database.from('blogs')
      .select('id,slug,title,description,created_at')
      .order('created_at', { ascending: false })
      .limit(limit || 12);
    return rows(await q);
  }

  async function getBlog(slug) {
    await ready();
    if (!slug) return null;
    return one(await cloud().database.from('blogs').select('*').eq('slug', slug));
  }

  async function listPosts(slug, includeDrafts) {
    await ready();
    var q = cloud().database.from('blog_posts')
      .select('id,blog_slug,title,content,published,created_at,updated_at')
      .eq('blog_slug', slug)
      .order('created_at', { ascending: false });
    if (!includeDrafts) q = q.eq('published', true);
    return rows(await q);
  }

  async function createPost(slug, title, content, published) {
    await ready();
    return one(await cloud().database.from('blog_posts').insert({
      blog_slug: slug,
      title: String(title || '').trim().slice(0, 120),
      content: String(content || '').slice(0, 20000),
      published: published !== false
    }).select());
  }

  async function updatePost(id, title, content, published) {
    await ready();
    return one(await cloud().database.from('blog_posts').update({
      title: String(title || '').trim().slice(0, 120),
      content: String(content || '').slice(0, 20000),
      published: published !== false,
      updated_at: new Date().toISOString()
    }).eq('id', id).select());
  }

  async function deletePost(id) {
    await ready();
    var removed = rows(await cloud().database.from('blog_posts').delete().eq('id', id).select());
    return removed.length > 0;
  }

  async function updateBlog(slug, title, description) {
    await ready();
    return one(await cloud().database.from('blogs').update({
      title: String(title || '').trim().slice(0, 60),
      description: String(description || '').trim().slice(0, 160),
      updated_at: new Date().toISOString()
    }).eq('slug', slug).select());
  }

  function isOwner(blog) {
    return !!(blog && state().uid && blog.owner_id === state().uid);
  }

  function formatDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  window.CZHBlogPlatform = {
    ready: ready,
    state: state,
    requireLogin: requireLogin,
    message: message,
    shareSuffix: shareSuffix,
    blogUrl: blogUrl,
    getMyBlog: getMyBlog,
    createMyBlog: createMyBlog,
    listBlogs: listBlogs,
    getBlog: getBlog,
    listPosts: listPosts,
    createPost: createPost,
    updatePost: updatePost,
    deletePost: deletePost,
    updateBlog: updateBlog,
    isOwner: isOwner,
    formatDate: formatDate
  };
})();
