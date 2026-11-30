import type { AdKind } from './types';

/**
 * ローカル開発・QA 用のモック広告オーバーレイ。
 * DOM 環境がない場合（ヘッドレスユニットテスト等）は即座に true を返す。
 */
export function runMockAdOverlay(
  mountEl: HTMLElement | null,
  kind: AdKind,
  durationMs = 1200,
): Promise<boolean> {
  if (!mountEl || typeof document === 'undefined') {
    return Promise.resolve(true);
  }

  return new Promise((resolve) => {
    let settled = false;
    let timerId: number | null = null;
    const totalSec = Math.max(0.2, durationMs / 1000);

    const overlay = document.createElement('div');
    overlay.className = 'mock-ad-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute(
      'aria-label',
      kind === 'rewarded' ? 'モック リワード広告' : 'モック ミッドゲーム広告',
    );

    const card = document.createElement('div');
    card.className = 'mock-ad-card';

    const title = document.createElement('div');
    title.className = 'mock-ad-title';
    title.textContent =
      kind === 'rewarded' ? 'MOCK REWARDED AD' : 'MOCK MIDGAME AD';

    const meta = document.createElement('div');
    meta.className = 'mock-ad-meta';
    meta.textContent = `テスト用モック広告再生中 (${totalSec.toFixed(1)}s)`;

    const actions = document.createElement('div');
    actions.className = 'mock-ad-actions';

    const finish = (granted: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
        timerId = null;
      }
      overlay.remove();
      resolve(granted);
    };

    if (kind === 'rewarded') {
      const completeBtn = document.createElement('button');
      completeBtn.type = 'button';
      completeBtn.className = 'mock-ad-btn mock-ad-btn-primary';
      completeBtn.textContent = '視聴完了（報酬あり）';
      completeBtn.disabled = true;
      completeBtn.addEventListener('click', () => finish(true));

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'mock-ad-btn';
      cancelBtn.textContent = 'キャンセル（報酬なし）';
      cancelBtn.addEventListener('click', () => finish(false));

      actions.append(completeBtn, cancelBtn);
      timerId = window.setTimeout(() => {
        completeBtn.disabled = false;
        meta.textContent = '視聴完了しました。報酬を受け取れます。';
      }, durationMs);
    } else {
      const skipBtn = document.createElement('button');
      skipBtn.type = 'button';
      skipBtn.className = 'mock-ad-btn mock-ad-btn-primary';
      skipBtn.textContent = 'スキップして戻る';
      skipBtn.addEventListener('click', () => finish(true));
      actions.append(skipBtn);

      timerId = window.setTimeout(() => {
        finish(true);
      }, durationMs);
    }

    card.append(title, meta, actions);
    overlay.append(card);
    mountEl.append(overlay);
  });
}
