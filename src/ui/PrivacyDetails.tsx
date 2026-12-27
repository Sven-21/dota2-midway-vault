import type { JSX } from 'preact';

/** Local in both editions, including when opened from file:// with no network. */
export function PrivacyDetails({ en }: { en: boolean }): JSX.Element {
  const offline = Boolean(window.__MIDWAY_INLINE_BUNDLE__);
  return (
    <details class="mv-privacy">
      <summary>{en ? 'Privacy & saves' : '隐私与存档'}</summary>
      <div>
        <p><strong>{en ? 'On this device' : '保存在这里'}</strong>
          {en
            ? ' Collections, pins and your poster name stay in this browser. Screenshots and backup files are processed here. There is no player account, analytics or save server.'
            : ' 收藏、置顶和海报昵称存在当前浏览器。截图和备份在本机读取，不上传原文件。本站没有玩家账号、统计脚本或云存档。'}
        </p>
        <p><strong>{en ? 'Network' : '哪些操作联网'}</strong>
          {offline
            ? (en ? ' The offline file makes no API requests. Opening an external link or scanning a QR code can go online.'
              : ' 离线文件不请求网络接口。主动打开外链、扫描二维码仍可能联网。')
            : (en
              ? ' GitHub Pages logs visitor IPs for security. Find Player sends the account ID to OpenDota, which sees your IP. Sync reads public match details. Opting in displays your purchase times. Preview and manual tier labels clear on close. Check for updates contacts GitHub. Both features are optional.'
              : ' GitHub Pages 出于安全目的记录访问 IP。点「查询玩家」会向 OpenDota 发送好友 ID，对方可见请求 IP。确认同步后再查公开对局。勾选后显示本人购买时间，预览及自标难度在关闭时清除。查新会访问 GitHub。两项功能均可跳过。')}
        </p>
        {!offline && (
          <p><strong>{en ? 'Guide radar' : '攻略雷达'}</strong>
            {en
              ? ' Filters run on this page. Opening a source takes you to another site, which can see your IP.'
              : ' 本页筛选不会上传搜索词。点原文或官方更新会前往其他网站，对方可见访问 IP。'}
          </p>
        )}
        <p><strong>{en ? 'Sharing' : '发给朋友之前'}</strong>
          {en
            ? ' Anyone with a compare link can read the shared progress. Posters show the name you enter. Keep JSON backups private. They can include your nickname and pins.'
            : ' 拿到对卡链接的人能读到分享进度，海报会显示手填昵称。JSON 备份还包含昵称和置顶，请自己保管，别发到群里。'}
        </p>
        <p><strong>{en ? 'Move or delete' : '换设备或清除'}</strong>
          {en
            ? ' Export JSON first, then preview and merge in the new browser. Clearing site data can erase both local copies and affect other pages on this host. Delete downloaded backups separately.'
            : ' 微信和系统浏览器可能各有一份进度。换设备或入口前先导出 JSON，再到新浏览器预览合并。清除网站数据会影响本机副本和同域其他页面，下载的备份要另行删除。'}
        </p>
      </div>
    </details>
  );
}
