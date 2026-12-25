import type { JSX } from 'preact';
import { BackupPanel, type BackupProps } from './BackupPanel';
import { buildShareUrl, copyTextSafe } from '../core/share';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { compareDecks, decodeShareCode } from '../core/bitset';
import { getSpriteStyle } from '../core/catalog';
import { pickName } from '../core/i18n';
import { drawQr, generateQrMatrix } from '../core/qr';
import type {
  CatalogLite,
  DeckCollections,
  Lang,
  SaveState,
} from '../types/schema';

export interface PosterCompareModalProps extends BackupProps {
  open: boolean;
  lang?: Lang;
  initialTab?: 'poster' | 'compare' | 'backup';
  onClose: () => void;
  catalog: CatalogLite;
  state: SaveState;
  shareCode: string;
  incomingFriendCode?: string | null;
  onSetNickname: (name: string) => Promise<void>;
  onSelectHero: (heroId: string) => void;
}

type TabKey = 'poster' | 'compare' | 'backup';
type PosterMode = 'lf' | 'flex';

const POSTER_W = 1080;
const POSTER_H = 1440;
const QR_CARD_SIZE = 376;
const QR_SIZE = 344; // >= 340px crisp QR requirement
const FONT_STACK = '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, -apple-system, sans-serif';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function clipText(text: string, maxLen: number): string {
  const trimmed = text.trim();
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

function drawPosterCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    lang: Lang;
    catalog: CatalogLite;
    state: SaveState;
    shareUrl: string;
    mode: PosterMode;
    nickname: string;
    achCount: number;
    souvenirCount: number;
    souvenirTotal: number;
    n5Count: number;
  },
): string {
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const { lang, catalog, state, shareUrl, mode, nickname, achCount, souvenirCount, souvenirTotal, n5Count } = opts;
  const isEn = lang === 'en';
  const achTarget = catalog.meta.achievementTarget || 22;
  const missingAch = Math.max(0, achTarget - achCount);
  const missingSouvenirs = Math.max(0, souvenirTotal - souvenirCount);
  const heroTotal = catalog.heroes.length || 31;

  // Background gradient (warm ebony)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, POSTER_H);
  bgGrad.addColorStop(0, '#1d1610');
  bgGrad.addColorStop(0.45, '#120e0b');
  bgGrad.addColorStop(1, '#0b0806');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // Subtle brass radial glow top-center
  const glow = ctx.createRadialGradient(POSTER_W / 2, 160, 40, POSTER_W / 2, 180, 560);
  glow.addColorStop(0, 'rgba(208, 164, 86, 0.22)');
  glow.addColorStop(1, 'rgba(208, 164, 86, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, POSTER_W, 740);

  // Double brass frame
  ctx.strokeStyle = 'rgba(201, 162, 94, 0.65)';
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 28, 28, POSTER_W - 56, POSTER_H - 56, 20);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(201, 162, 94, 0.28)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, 42, 42, POSTER_W - 84, POSTER_H - 84, 14);
  ctx.stroke();

  // Header eyebrow
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#c9a25e';
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText(isEn ? 'DOTA 2 · MIDWAY VAULT' : 'DOTA 2 · 迷乱奇境 · 奇珍藏馆', 72, 72);

  // The user can enter arbitrary visible text. Never populate this from OpenDota.
  const displayName = nickname.trim() ? clipText(nickname.trim(), 16) : (isEn ? 'Traveler' : '迷乱旅人');
  ctx.textAlign = 'right';
  ctx.fillStyle = '#bfb096';
  ctx.font = `500 24px ${FONT_STACK}`;
  ctx.fillText(isEn ? `Collector: ${displayName}` : `收藏家：${displayName}`, POSTER_W - 72, 72);
  ctx.textAlign = 'left';

  // Headline banner (dual mode: lf / flex)
  const headline = isEn
    ? (mode === 'flex'
      ? `Flex: ${achCount} Antiques, Done!`
      : missingAch > 0
        ? `LFG: Need ${missingAch} more antiques!`
        : `LFG: Need ${missingSouvenirs} more souvenirs!`)
    : (mode === 'flex'
      ? `炫耀版：${achCount} 件古董，收工！`
      : missingAch > 0
        ? `求车版：还差这 ${missingAch} 件古董，谁带我？`
        : `求车版：还差这 ${missingSouvenirs} 件纪念品，谁带我？`);

  const bannerGrad = ctx.createLinearGradient(72, 126, POSTER_W - 72, 210);
  if (mode === 'flex') {
    bannerGrad.addColorStop(0, 'rgba(63, 143, 122, 0.34)');
    bannerGrad.addColorStop(1, 'rgba(201, 162, 94, 0.24)');
  } else {
    bannerGrad.addColorStop(0, 'rgba(155, 44, 44, 0.42)');
    bannerGrad.addColorStop(1, 'rgba(201, 162, 94, 0.16)');
  }
  ctx.fillStyle = bannerGrad;
  drawRoundedRect(ctx, 72, 128, POSTER_W - 144, 88, 14);
  ctx.fill();
  ctx.strokeStyle = mode === 'flex' ? 'rgba(92, 184, 159, 0.65)' : 'rgba(201, 162, 94, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#f5eedc';
  ctx.font = `700 40px ${FONT_STACK}`;
  ctx.fillText(headline, 102, 150);

  // KPI row: Left big progress (X / 184), Right achievement seal
  ctx.fillStyle = '#1b1510';
  drawRoundedRect(ctx, 72, 244, 590, 224, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201, 162, 94, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#b9a88b';
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText(isEn ? 'Souvenir Collection' : '纪念品收集进度', 106, 274);

  ctx.fillStyle = '#f3ebd8';
  ctx.font = `800 84px ${FONT_STACK}`;
  ctx.fillText(`${souvenirCount}`, 102, 314);
  const countW = ctx.measureText(`${souvenirCount}`).width;
  ctx.fillStyle = '#9c8b6e';
  ctx.font = `600 44px ${FONT_STACK}`;
  ctx.fillText(` / ${souvenirTotal}`, 108 + countW, 348);

  const pct = souvenirTotal > 0 ? Math.min(1, souvenirCount / souvenirTotal) : 0;
  ctx.fillStyle = '#2d241b';
  drawRoundedRect(ctx, 106, 420, 520, 20, 10);
  ctx.fill();
  if (pct > 0) {
    const barGrad = ctx.createLinearGradient(106, 0, 626, 0);
    barGrad.addColorStop(0, '#a87d39');
    barGrad.addColorStop(1, '#e8c98a');
    ctx.fillStyle = barGrad;
    drawRoundedRect(ctx, 106, 420, Math.max(20, 520 * pct), 20, 10);
    ctx.fill();
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8c98a';
  ctx.font = `700 26px ${FONT_STACK}`;
  ctx.fillText(`${Math.round(pct * 100)}%`, 626, 274);
  ctx.textAlign = 'left';

  // Achievement seal card
  ctx.fillStyle = '#1b1510';
  drawRoundedRect(ctx, 686, 244, 322, 224, 16);
  ctx.fill();
  ctx.strokeStyle = achCount >= achTarget ? 'rgba(92, 184, 159, 0.7)' : 'rgba(201, 162, 94, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Circular wax/brass seal
  const cx = 847;
  const cy = 356;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.fillStyle = achCount >= achTarget ? '#22594b' : '#6e1e1e';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#e3be76';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 74, 0, Math.PI * 2);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(243, 235, 216, 0.5)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#f5eedc';
  ctx.font = `800 44px ${FONT_STACK}`;
  ctx.fillText(`${achCount}/${achTarget}`, cx, 322);
  ctx.fillStyle = '#e8c98a';
  ctx.font = `600 20px ${FONT_STACK}`;
  ctx.fillText(
    isEn
      ? (achCount >= achTarget ? 'Achieved!' : 'Antique Seal')
      : (achCount >= achTarget ? '古董大章·达成' : '古董成就章'),
    cx,
    376,
  );
  ctx.textAlign = 'left';

  // 31 Hero N5 stamp wall
  ctx.fillStyle = '#18130f';
  drawRoundedRect(ctx, 72, 496, POSTER_W - 144, 398, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201, 162, 94, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#e8c98a';
  ctx.font = `700 26px ${FONT_STACK}`;
  ctx.fillText(isEn ? 'Hero N5 Stamp Wall' : '英雄 N5 印章墙', 102, 520);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#bfb096';
  ctx.font = `600 24px ${FONT_STACK}`;
  ctx.fillText(isEn ? `Stamped ${n5Count} / ${heroTotal}` : `已盖章 ${n5Count} / ${heroTotal}`, POSTER_W - 102, 522);
  ctx.textAlign = 'left';

  const n5Set = new Set(state.n5Heroes);
  const clearedSet = new Set(state.clearedHeroes);
  const cols = 8;
  const cellGap = 10;
  const gridX = 100;
  const gridY = 568;
  const gridW = POSTER_W - 200;
  const cellW = Math.floor((gridW - cellGap * (cols - 1)) / cols);
  const cellH = 68;

  catalog.heroes.slice(0, 32).forEach((hero, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = gridX + col * (cellW + cellGap);
    const y = gridY + row * (cellH + cellGap);
    const isN5 = n5Set.has(hero.id);
    const isCleared = clearedSet.has(hero.id);

    drawRoundedRect(ctx, x, y, cellW, cellH, 10);
    if (isN5) {
      ctx.fillStyle = 'rgba(155, 44, 44, 0.45)';
      ctx.fill();
      ctx.strokeStyle = '#e8c98a';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (isCleared) {
      ctx.fillStyle = 'rgba(63, 143, 122, 0.28)';
      ctx.fill();
      ctx.strokeStyle = '#4fb397';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#221c17';
      ctx.fill();
      ctx.strokeStyle = 'rgba(201, 162, 94, 0.16)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = isN5 ? '#f5eedc' : isCleared ? '#cbe8de' : '#857762';
    ctx.font = `${isN5 ? '700' : '500'} ${isEn ? '14' : '18'}px ${FONT_STACK}`;
    ctx.fillText(clipText(pickName(lang, hero), isEn ? 8 : 4), x + cellW / 2, y + 14);
    ctx.fillStyle = isN5 ? '#f0cf8c' : isCleared ? '#6bcab0' : '#5e5243';
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.fillText(
      isN5 ? 'N5' : isCleared ? (isEn ? 'CLR' : '通关') : (isEn ? '---' : '待打'),
      x + cellW / 2,
      y + 42,
    );
  });
  ctx.textAlign = 'left';

  // Bottom left: 3 rarest collectibles
  const souvenirSet = new Set(state.souvenirs);
  const ownedRare = catalog.souvenirs
    .filter(s => s.inPool && souvenirSet.has(s.id))
    .sort((a, b) => a.heroCount - b.heroCount || a.name.localeCompare(b.name))
    .slice(0, 3);
  const fallbackRare = ownedRare.length < 3
    ? catalog.souvenirs
      .filter(s => s.inPool && !souvenirSet.has(s.id))
      .sort((a, b) => a.heroCount - b.heroCount || a.name.localeCompare(b.name))
      .slice(0, 3 - ownedRare.length)
      .map(s => ({ item: s, collected: false }))
    : [];
  const rareList = [
    ...ownedRare.map(item => ({ item, collected: true })),
    ...fallbackRare,
  ];

  ctx.fillStyle = '#18130f';
  drawRoundedRect(ctx, 72, 922, 536, 408, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(201, 162, 94, 0.34)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#e8c98a';
  ctx.font = `700 26px ${FONT_STACK}`;
  ctx.fillText(
    isEn
      ? (ownedRare.length > 0 ? '3 Rarest Collectibles' : '3 Rarest Targets')
      : (ownedRare.length > 0 ? '3 件最稀有藏品' : '3 件最稀有目标'),
    102,
    952,
  );

  rareList.forEach(({ item, collected }, idx) => {
    const ry = 1004 + idx * 100;
    drawRoundedRect(ctx, 100, ry, 480, 82, 12);
    ctx.fillStyle = collected ? 'rgba(201, 162, 94, 0.14)' : 'rgba(255, 255, 255, 0.03)';
    ctx.fill();
    ctx.strokeStyle = collected ? 'rgba(201, 162, 94, 0.5)' : 'rgba(201, 162, 94, 0.18)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Rank badge
    drawRoundedRect(ctx, 118, ry + 18, 56, 46, 8);
    ctx.fillStyle = collected ? '#8c692a' : '#3a3026';
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f5eedc';
    ctx.font = `800 20px ${FONT_STACK}`;
    ctx.fillText(`#${idx + 1}`, 146, ry + 30);
    ctx.textAlign = 'left';

    ctx.fillStyle = collected ? '#f5eedc' : '#b8a98f';
    ctx.font = `700 ${isEn ? '22' : '26'}px ${FONT_STACK}`;
    ctx.fillText(clipText(pickName(lang, item), isEn ? 20 : 10), 192, ry + 16);

    ctx.fillStyle = collected ? '#5cb89f' : '#8d7d67';
    ctx.font = `500 18px ${FONT_STACK}`;
    ctx.fillText(
      isEn
        ? `${item.heroCount} hero(es) · ${collected ? 'Owned' : 'Missing'}`
        : `仅 ${item.heroCount} 位英雄可出 · ${collected ? '已入藏' : '待收集'}`,
      192,
      ry + 50,
    );
  });

  // Bottom right: high-contrast QR card (>= 340px QR matrix)
  const qrCardX = POSTER_W - 72 - QR_CARD_SIZE;
  const qrCardY = 922;
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, qrCardX, qrCardY, QR_CARD_SIZE, QR_CARD_SIZE + 32, 16);
  ctx.fill();
  ctx.strokeStyle = '#c9a25e';
  ctx.lineWidth = 3;
  ctx.stroke();

  const qrOffsetX = qrCardX + Math.floor((QR_CARD_SIZE - QR_SIZE) / 2);
  const qrOffsetY = qrCardY + Math.floor((QR_CARD_SIZE - QR_SIZE) / 2);
  try {
    const matrix = generateQrMatrix(shareUrl);
    drawQr(ctx, matrix, qrOffsetX, qrOffsetY, QR_SIZE);
  } catch {
    ctx.fillStyle = '#14100c';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText(isEn ? 'QR error' : '二维码生成失败', qrCardX + QR_CARD_SIZE / 2, qrCardY + 170);
    ctx.textAlign = 'left';
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#2d231a';
  ctx.font = `700 20px ${FONT_STACK}`;
  ctx.fillText(isEn ? 'Scan to compare decks' : '扫码查看 · 好友零后端对卡', qrCardX + QR_CARD_SIZE / 2, qrCardY + QR_CARD_SIZE - 2);
  ctx.textAlign = 'left';

  // Footer anti-block tip + disclaimer
  ctx.strokeStyle = 'rgba(201, 162, 94, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(72, 1358);
  ctx.lineTo(POSTER_W - 72, 1358);
  ctx.stroke();

  ctx.fillStyle = '#e8c98a';
  ctx.font = `600 22px ${FONT_STACK}`;
  ctx.fillText(isEn ? 'Open link in browser if blocked' : '微信打不开？复制网址到浏览器', 72, 1374);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#8b7b65';
  ctx.font = `500 18px ${FONT_STACK}`;
  ctx.fillText(
    isEn ? 'Fan-made · QR shares progress' : '玩家自制 · 扫码可见分享进度',
    POSTER_W - 72,
    1377,
  );
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

function formatCollectionCounts(col: Partial<DeckCollections>, lang: Lang): string {
  const isEn = lang === 'en';
  const parts: string[] = [];
  if (col.souvenirs?.length) parts.push(isEn ? `Souv ${col.souvenirs.length}` : `纪念品 ${col.souvenirs.length}`);
  if (col.antiques?.length) parts.push(isEn ? `Ant ${col.antiques.length}` : `古董 ${col.antiques.length}`);
  if (col.n5Heroes?.length) parts.push(isEn ? `N5 ${col.n5Heroes.length}` : `N5英雄 ${col.n5Heroes.length}`);
  if (col.clearedHeroes?.length) parts.push(isEn ? `Clr ${col.clearedHeroes.length}` : `通关 ${col.clearedHeroes.length}`);
  if (col.ownedHeroes?.length) parts.push(isEn ? `Own ${col.ownedHeroes.length}` : `已购英雄 ${col.ownedHeroes.length}`);
  return parts.length ? parts.join(' / ') : (isEn ? 'No changes' : '无变化');
}

export function PosterCompareModal(props: PosterCompareModalProps): JSX.Element | null {
  const {
    open,
    lang = 'zh',
    initialTab,
    onClose,
    catalog,
    state,
    shareCode,
    incomingFriendCode,
    onSetNickname,
    onSelectHero,
  } = props;
  const isEn = lang === 'en';

  const achTarget = catalog.meta.achievementTarget || 22;
  const achSet = useMemo(
    () => new Set(catalog.antiques.filter(a => a.countsForAchievement).map(a => a.id)),
    [catalog.antiques],
  );
  const poolSet = useMemo(
    () => new Set(catalog.souvenirs.filter(s => s.inPool).map(s => s.id)),
    [catalog.souvenirs],
  );
  const heroById = useMemo(() => new Map(catalog.heroes.map(h => [h.id, h])), [catalog.heroes]);
  const souvenirById = useMemo(() => new Map(catalog.souvenirs.map(s => [s.id, s])), [catalog.souvenirs]);
  const antiqueById = useMemo(() => new Map(catalog.antiques.map(a => [a.id, a])), [catalog.antiques]);

  const achCount = useMemo(
    () => state.antiques.filter(id => achSet.has(id)).length,
    [state.antiques, achSet],
  );
  const souvenirCount = useMemo(
    () => state.souvenirs.filter(id => poolSet.has(id)).length,
    [state.souvenirs, poolSet],
  );
  const souvenirTotal = poolSet.size || 184;
  const isComplete = achCount >= achTarget;

  const [activeTab, setActiveTab] = useState<TabKey>(initialTab ?? (incomingFriendCode ? 'compare' : 'poster'));
  const [posterMode, setPosterMode] = useState<PosterMode>(isComplete ? 'flex' : 'lf');
  const [nicknameDraft, setNicknameDraft] = useState(state.nickname);
  const [savingNick, setSavingNick] = useState(false);
  const [posterDataUrl, setPosterDataUrl] = useState<string>('');
  const [copyToast, setCopyToast] = useState<string | null>(null);

  // Compare state (strictly read-only!)
  const [friendInput, setFriendInput] = useState(incomingFriendCode ?? '');
  const [expandedBucket, setExpandedBucket] = useState<'onlyMine' | 'onlyTheirs' | 'bothMissing' | null>('onlyTheirs');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shareUrl = useMemo(() => buildShareUrl(shareCode), [shareCode]);

  // Sync defaults only when modal transitions to open (or incomingFriendCode changes)
  useEffect(() => {
    if (!open) return;
    setNicknameDraft(state.nickname);
    setPosterMode(isComplete ? 'flex' : 'lf');
    if (initialTab) setActiveTab(initialTab);
    else if (incomingFriendCode) setActiveTab('compare');
    if (incomingFriendCode) setFriendInput(incomingFriendCode);
  }, [open, initialTab, incomingFriendCode]);

  // Keep nickname draft synced if external state changes without resetting active tab or poster mode
  useEffect(() => {
    if (!open) return;
    setNicknameDraft(state.nickname);
  }, [open, state.nickname]);

  // Esc key closes dialog
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Render 1080×1440 poster canvas whenever inputs change on poster tab
  useEffect(() => {
    if (!open || activeTab !== 'poster') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = drawPosterCanvas(canvas, {
      lang,
      catalog,
      state,
      shareUrl,
      mode: posterMode,
      nickname: nicknameDraft,
      achCount,
      souvenirCount,
      souvenirTotal,
      n5Count: state.n5Heroes.length,
    });
    setPosterDataUrl(dataUrl);
  }, [open, activeTab, lang, catalog, state, shareUrl, posterMode, nicknameDraft, achCount, souvenirCount, souvenirTotal]);

  // Clear transient copy toast after 2.4s
  useEffect(() => {
    if (!copyToast) return;
    const timer = window.setTimeout(() => setCopyToast(null), 2400);
    return () => window.clearTimeout(timer);
  }, [copyToast]);

  // Strictly read-only compare calculation
  const compareState = useMemo(() => {
    const trimmed = friendInput.trim();
    if (!trimmed) return null;
    const decoded = decodeShareCode(trimmed, catalog.bitsetOrder);
    if ('error' in decoded) return { ok: false as const, error: decoded.error };
    const diff = compareDecks(state, decoded, catalog);
    return { ok: true as const, decoded, diff };
  }, [friendInput, catalog, state]);

  if (!open) return null;

  const handleSaveNickname = async () => {
    setSavingNick(true);
    try {
      await onSetNickname(nicknameDraft.trim().slice(0, 16));
      setCopyToast(isEn ? 'Nickname saved' : '海报昵称已保存');
    } catch {
      setCopyToast(isEn ? 'Failed to save nickname' : '昵称保存失败');
    } finally {
      setSavingNick(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyTextSafe(text);
    setCopyToast(ok ? (isEn ? `Copied ${label}` : `已复制${label}`) : (isEn ? 'Copy failed, select manually' : '复制失败，请手动长按选中'));
  };

  const handleDownloadPoster = () => {
    if (!posterDataUrl) return;
    const a = document.createElement('a');
    a.href = posterDataUrl;
    a.download = `midway-vault-${posterMode}-${achCount}of${achTarget}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const renderBucketTags = (bucket: DeckCollections) => {
    const items = [
      ...bucket.antiques.map(id => {
        const entry = antiqueById.get(id);
        return { key: `a-${id}`, label: entry ? pickName(lang, entry) : id, kind: isEn ? 'Ant' : '古董', cls: '古董' };
      }),
      ...bucket.souvenirs.map(id => {
        const entry = souvenirById.get(id);
        return { key: `s-${id}`, label: entry ? pickName(lang, entry) : id, kind: isEn ? 'Souv' : '纪念品', cls: '纪念品' };
      }),
      ...bucket.n5Heroes.map(id => {
        const entry = heroById.get(id);
        return { key: `n-${id}`, label: entry ? pickName(lang, entry) : id, kind: 'N5', cls: 'N5' };
      }),
    ];
    if (!items.length) return <p class="mv-compare-empty">{isEn ? 'None in this bucket.' : '此项为空。'}</p>;
    return (
      <div class="mv-compare-tag-list">
        {items.slice(0, 40).map(item => (
          <span key={item.key} class={`mv-compare-tag mv-compare-tag--${item.cls}`}>
            <small>{item.kind}</small> {item.label}
          </span>
        ))}
        {items.length > 40 && (
          <span class="mv-compare-more">
            {isEn ? `${items.length - 40} more hidden` : `其余 ${items.length - 40} 项已折叠`}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      class="mv-modal-backdrop mv-poster-backdrop"
      role="presentation"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        class="mv-modal mv-modal--wide mv-poster-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mv-poster-title"
      >
        <header class="mv-modal-header mv-poster-header">
          <div>
            <h2 id="mv-poster-title" class="mv-modal-title">
              {isEn ? 'Share · Compare · Backup' : '晒卡 · 对卡 · 存档'}
            </h2>
            <p class="mv-modal-subtitle">
              {isEn
                ? 'Share progress only · Your code contains no Dota ID'
                : '54 字符短码只分享进度，不含 Dota ID'}
            </p>
          </div>
          <button type="button" class="mv-modal-close" aria-label={isEn ? 'Close dialog' : '关闭窗口'} onClick={onClose}>
            ×
          </button>
        </header>

        <nav class="mv-poster-tabs" role="tablist" aria-label={isEn ? 'Share & backup tabs' : '晒卡与备份功能切换'}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'poster'}
            class={`mv-poster-tab ${activeTab === 'poster' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('poster')}
          >
            {isEn ? 'Poster' : '晒卡海报'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'compare'}
            class={`mv-poster-tab ${activeTab === 'compare' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('compare')}
          >
            {isEn ? 'Compare' : '好友对卡'}
            {incomingFriendCode && <span class="mv-poster-tab-dot" aria-label={isEn ? 'Friend deck loaded' : '有好友卡面'} />}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'backup'}
            class={`mv-poster-tab ${activeTab === 'backup' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('backup')}
          >
            {isEn ? 'Backup' : '存档备份'}
          </button>
        </nav>

        {copyToast && <div class="mv-poster-toast" role="status">{copyToast}</div>}

        <div class="mv-modal-body mv-poster-body">
          {/* Tab 1: 1080×1440 Poster */}
          {props.storageMode === 'memory_only' && activeTab !== 'backup' &&
            <p role="alert" class="mv-save-inline">{isEn ? 'Temporary session. Back up before leaving.' : '当前仅本页有效，离开前请到“存档”备份。'}</p>}
          {activeTab === 'poster' && (
            <div class="mv-poster-panel">
              <div class="mv-poster-controls">
                <div class="mv-poster-mode-switch" role="group" aria-label={isEn ? 'Poster style' : '海报文案风格'}>
                  <button
                    type="button"
                    class={`mv-btn ${posterMode === 'lf' ? 'mv-btn-wax' : 'mv-btn-ghost'}`}
                    onClick={() => setPosterMode('lf')}
                  >
                    {isEn ? 'LFG' : '求车版'}
                  </button>
                  <button
                    type="button"
                    class={`mv-btn ${posterMode === 'flex' ? 'mv-btn-verdigris' : 'mv-btn-ghost'}`}
                    onClick={() => setPosterMode('flex')}
                  >
                    {isEn ? 'Flex' : '炫耀版'}
                  </button>
                </div>

                <div class="mv-poster-nick-row">
                  <label for="mv-poster-nick-input">
                    {isEn ? 'Visible on the poster (optional, avoid IDs)' : '海报昵称（选填，公开可见，建议别填 ID）'}
                  </label>
                  <div class="mv-poster-nick-input-wrap">
                    <input
                      id="mv-poster-nick-input"
                      type="text"
                      maxLength={16}
                      placeholder={isEn ? 'Traveler' : '迷乱旅人'}
                      value={nicknameDraft}
                      onInput={e => setNicknameDraft((e.currentTarget as HTMLInputElement).value)}
                    />
                    <button
                      type="button"
                      class="mv-btn mv-btn-ghost"
                      disabled={savingNick}
                      onClick={handleSaveNickname}
                    >
                      {savingNick ? (isEn ? 'Saving...' : '保存中…') : (isEn ? 'Save' : '记住昵称')}
                    </button>
                  </div>
                </div>
              </div>

              {/* Hidden offscreen canvas used to render crisp 1080×1440 PNG */}
              <canvas
                ref={canvasRef}
                width={POSTER_W}
                height={POSTER_H}
                style={{ display: 'none' }}
                aria-hidden="true"
              />

              <div class="mv-poster-preview-wrap">
                {posterDataUrl ? (
                  <img
                    src={posterDataUrl}
                    alt={isEn
                      ? `Midway Vault poster: souvenirs ${souvenirCount}/${souvenirTotal}, antiques ${achCount}/${achTarget}`
                      : `迷乱奇境奇珍藏馆海报：纪念品 ${souvenirCount}/${souvenirTotal}，古董 ${achCount}/${achTarget}`}
                    class="mv-poster-img"
                  />
                ) : (
                  <div class="mv-poster-loading">{isEn ? 'Rendering 1080×1440 poster...' : '正在渲染 1080×1440 海报…'}</div>
                )}
              </div>

              <p class="mv-poster-save-tip">
                {isEn ? (
                  <>
                    <strong>Mobile: long-press the poster image to save or share.</strong>
                    {' '}Anyone with the QR code or link can read your shared progress. Check the visible name before sharing.
                  </>
                ) : (
                  <>
                    <strong>微信 / 手机端：长按上方海报图片即可保存或发给队友。</strong>
                    {' '}拿到二维码或链接的人能读到这份进度。发图前检查昵称，微信打不开可复制下方网址到浏览器。
                  </>
                )}
              </p>

              <div class="mv-poster-actions">
                <button
                  type="button"
                  class="mv-btn mv-btn-primary"
                  disabled={!posterDataUrl}
                  onClick={handleDownloadPoster}
                >
                  {isEn ? 'Download PNG Poster' : '下载高清海报 PNG'}
                </button>
                <button
                  type="button"
                  class="mv-btn mv-btn-ghost"
                  onClick={() => handleCopy(shareUrl, isEn ? 'share link' : '对卡链接')}
                >
                  {isEn ? 'Copy compare link' : '复制对卡链接'}
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Read-only Compare Deck */}
          {activeTab === 'compare' && (
            <div class="mv-compare-panel">
              {incomingFriendCode && (
                <div class="mv-compare-readonly-banner" role="note">
                  {isEn ? (
                    <>
                      <strong>Read-only compare: </strong>
                      Loaded from share link. <strong>Will never overwrite your local save.</strong>
                    </>
                  ) : (
                    <>
                      <strong>只读对卡模式：</strong>
                      已从分享链接载入好友卡面，<strong>绝不会自动覆盖或改动你的本地存档</strong>。
                    </>
                  )}
                </div>
              )}

              <div class="mv-compare-input-block">
                <label for="mv-compare-code-input">
                  {isEn ? 'Paste a friend’s 54-char code (or #c= link)' : '粘贴好友的 54 字符分享码（或带 #c= 的链接）'}
                </label>
                <div class="mv-compare-input-row">
                  <input
                    id="mv-compare-code-input"
                    type="text"
                    class="mv-compare-input"
                    placeholder={isEn ? 'e.g. AQIDBA... (54 chars) or full link' : '例如：AQIDBA...（54 字符）或完整分享链接'}
                    value={friendInput}
                    onInput={e => setFriendInput((e.currentTarget as HTMLInputElement).value)}
                  />
                  {friendInput && (
                    <button type="button" class="mv-btn mv-btn-ghost" onClick={() => setFriendInput('')}>
                      {isEn ? 'Clear' : '清空'}
                    </button>
                  )}
                </div>
              </div>

              {compareState && !compareState.ok && (
                <div class="mv-opendota-inline-error" role="alert">
                  {compareState.error}
                </div>
              )}

              {compareState && compareState.ok && (
                <div class="mv-compare-result">
                  <div class="mv-compare-summary-grid">
                    <button
                      type="button"
                      class={`mv-compare-stat-card ${expandedBucket === 'onlyMine' ? 'is-active' : ''}`}
                      onClick={() => setExpandedBucket('onlyMine')}
                    >
                      <span class="mv-compare-stat-label">{isEn ? 'Only I Have' : '我有他没有'}</span>
                      <strong>
                        {compareState.diff.onlyMine.souvenirs.length + compareState.diff.onlyMine.antiques.length}
                      </strong>
                      <small>{formatCollectionCounts(compareState.diff.onlyMine, lang)}</small>
                    </button>

                    <button
                      type="button"
                      class={`mv-compare-stat-card ${expandedBucket === 'onlyTheirs' ? 'is-active' : ''}`}
                      onClick={() => setExpandedBucket('onlyTheirs')}
                    >
                      <span class="mv-compare-stat-label">{isEn ? 'Only They Have' : '他有我没有'}</span>
                      <strong>
                        {compareState.diff.onlyTheirs.souvenirs.length + compareState.diff.onlyTheirs.antiques.length}
                      </strong>
                      <small>{formatCollectionCounts(compareState.diff.onlyTheirs, lang)}</small>
                    </button>

                    <button
                      type="button"
                      class={`mv-compare-stat-card ${expandedBucket === 'bothMissing' ? 'is-active' : ''}`}
                      onClick={() => setExpandedBucket('bothMissing')}
                    >
                      <span class="mv-compare-stat-label">{isEn ? 'Both Missing' : '你们都缺'}</span>
                      <strong>
                        {compareState.diff.bothMissing.souvenirs.length + compareState.diff.bothMissing.antiques.length}
                      </strong>
                      <small>{formatCollectionCounts(compareState.diff.bothMissing, lang)}</small>
                    </button>
                  </div>

                  {expandedBucket && (
                    <section class="mv-compare-detail-box">
                      <h3>
                        {expandedBucket === 'onlyMine'
                          ? (isEn ? 'Only I Have' : '我有他没有')
                          : expandedBucket === 'onlyTheirs'
                            ? (isEn ? 'Only They Have' : '他有我没有')
                            : (isEn ? 'Both Missing' : '你们都缺')}
                      </h3>
                      {renderBucketTags(compareState.diff[expandedBucket])}
                    </section>
                  )}

                  <section class="mv-compare-coop">
                    <h3>{isEn ? 'Top 3 Co-op Heroes' : '推荐双排最赚 3 英雄'}</h3>
                    {compareState.diff.topCoopHeroes.length === 0 ? (
                      <p class="mv-compare-empty">
                        {isEn ? 'No shared missing goals left. Congrats!' : '双方共同缺失目标已清空，恭喜双双毕业！'}
                      </p>
                    ) : (
                      <div class="mv-opendota-rec-list">
                        {compareState.diff.topCoopHeroes.map((item, idx) => (
                          <button
                            key={item.heroId}
                            type="button"
                            class="mv-opendota-rec-card"
                            onClick={() => {
                              onSelectHero(item.heroId);
                              onClose();
                            }}
                          >
                            <span class="mv-opendota-rec-rank">#{idx + 1}</span>
                            <span class="mv-sprite" style={getSpriteStyle(item.hero.sprite, catalog.sheets, 40)} />
                            <div class="mv-opendota-rec-body">
                              <div class="mv-opendota-rec-name">
                                <strong>{pickName(lang, item.hero)}</strong>
                                <span class="mv-opendota-rec-score">
                                  {isEn ? `Shared +${item.score}` : `共同可补 ${item.score} 项`}
                                </span>
                              </div>
                              <p class="mv-opendota-rec-reason">
                                {isEn
                                  ? `${item.antiques.length} shared antiques · ${item.souvenirs.length} shared souvenirs`
                                  : `共同缺古董 ${item.antiques.length} 件 · 共同缺纪念品 ${item.souvenirs.length} 件`}
                              </p>
                            </div>
                            <span class="mv-opendota-rec-go" aria-hidden="true">→</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </section>

                </div>
              )}
            </div>
          )}

          {activeTab === 'backup' && <BackupPanel {...props} />}
        </div>
      </div>
    </div>
  );
}
