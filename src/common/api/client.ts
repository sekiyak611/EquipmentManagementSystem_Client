// APIを呼ぶ部品（詳細設計 common.md 11.3、API設計 2章）。
// 各機能の api.ts から apiGet・apiPost・apiPut・apiDelete を使う。ファイルを受け取るときは apiDownload。

/** 返す値の errors の1件（API設計 2.4） */
export type ErrorItem = {
  field: string | null;
  message: string;
  /** CSVの行番号（CSVの行のエラーのときだけ） */
  row?: number;
  /** CSVのその行の管理番号（CSVの行のエラーのときだけ） */
  managementNo?: string;
};

/** APIが返す値の形（API設計 2.4） */
type ApiResponse<T> = {
  status: number;
  message: string;
  data: T;
  errors: ErrorItem[] | null;
};

/** サーバーの答えが読めなかったときの文（API設計 2.4 の 500 と同じ） */
const UNREADABLE_MESSAGE =
  '問題が発生しました。時間をおいて、もう一度お試しください。続く場合は総務に連絡してください。';

/** APIが失敗したときに投げるエラー。各画面は message を赤の帯に、errors を入力欄の下に出す */
export class ApiError extends Error {
  readonly status: number;
  readonly errors: ErrorItem[];

  constructor(status: number, message: string, errors: ErrorItem[] | null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors ?? [];
  }

  /** 入力欄の名前ごとのメッセージ（同じ欄に2つ以上あれば最初のもの） */
  fieldMessages(): Record<string, string> {
    const result: Record<string, string> = {};
    for (const item of this.errors) {
      if (item.field && !(item.field in result)) {
        result[item.field] = item.message;
      }
    }
    return result;
  }
}

/** 401（ログインしていない）のときに呼ぶ処理。common/auth の AuthProvider が、ログイン画面に移す処理を入れる（common.md 11.9） */
let unauthorizedHandler: () => void = () => {};

export function setUnauthorizedHandler(handler: () => void): void {
  unauthorizedHandler = handler;
}

/** クッキー XSRF-TOKEN（なりすまし対策の合言葉）の値 */
function readXsrfToken(): string | null {
  const found = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('XSRF-TOKEN='));
  return found ? decodeURIComponent(found.substring('XSRF-TOKEN='.length)) : null;
}

/** 合言葉を受け取っている最中の GET /api/health。受け取り終わるまで、すべての呼び出しがこれを待つ（下の説明） */
let xsrfRequest: Promise<void> | null = null;

/**
 * 合言葉を用意する。クッキーがまだなければ、GET /api/health を呼んで受け取る。
 * 開発中は画面を Vite が配るので、最初はクッキーがないため（common.md 11.8 の3）。
 *
 * 受け取るのは、同時に1回だけにし、その間は、GET も含めて、ほかの呼び出しを出さずに待たせる（障害 ZPOP-443）。
 * Server は、クッキーがないリクエストごとに別の合言葉を作ってクッキーで渡すため、同時に出た別の呼び出し
 * （例：画面を開いたときのログイン確認 A-03）の応答が、後からクッキーを上書きすると、POST に付けた合言葉と
 * クッキーが食い違って 403 になることがあったため。
 */
async function ensureXsrfToken(): Promise<string | null> {
  const token = readXsrfToken();
  if (token) {
    return token;
  }
  if (!xsrfRequest) {
    xsrfRequest = fetch('/api/health', { credentials: 'same-origin' })
      .then(() => undefined)
      // つながらないときは、ここでは投げない。続く本来の呼び出しが、つながらない（status 0）エラーになる
      .catch(() => undefined)
      .finally(() => {
        xsrfRequest = null;
      });
  }
  await xsrfRequest;
  return readXsrfToken();
}

/** 呼び出しごとの指定 */
export type RequestOptions = {
  /**
   * false にすると、401 のときにログイン画面へ移さない（エラーを投げるだけ）。最初は true。
   * 使ってよいのは、ログインしているかを確かめるだけの呼び出し（A-03）と、ログアウト（A-02）だけ（common.md 11.3）
   */
  redirectOnUnauthorized?: boolean;
};

/** 合言葉を用意してから呼び出す。つながらなければ、status 0 の ApiError を投げる */
async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  // GET も、合言葉を受け取る間は待つ（合言葉は、POST・PUT・DELETE のときだけ付ける）
  const token = await ensureXsrfToken();
  if (method !== 'GET' && token) {
    headers['X-XSRF-TOKEN'] = token;
  }
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    // ファイルのアップロード（API設計 2.6）。Content-Type はブラウザが付ける
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  try {
    return await fetch(path, { method, headers, body: payload, credentials: 'same-origin' });
  } catch {
    // つながらない（スマートフォンが圏外、サーバーが止まっている、など）。status は 0 にする
    throw new ApiError(0, UNREADABLE_MESSAGE, null);
  }
}

/** 返す値の形（API設計 2.4）として読む。JSON でなければ null */
async function readApiResponse<T>(response: Response): Promise<ApiResponse<T> | null> {
  try {
    const json = (await response.json()) as ApiResponse<T>;
    return json && typeof json.status === 'number' ? json : null;
  } catch {
    return null;
  }
}

/** 失敗した答えから、投げる ApiError を作る。json が null なのは、JSON でない答え（サーバーが止まっていて、Vite が 502 などを返した、など） */
function toApiError(response: Response, json: ApiResponse<unknown> | null): ApiError {
  return json
    ? new ApiError(json.status, json.message, json.errors)
    : new ApiError(response.status, UNREADABLE_MESSAGE, null);
}

async function request<T>(method: string, path: string, body?: unknown, options?: RequestOptions): Promise<T> {
  const response = await send(method, path, body);
  const json = await readApiResponse<T>(response);

  if (response.status === 401 && options?.redirectOnUnauthorized !== false) {
    unauthorizedHandler();
  }
  if (!json || !response.ok) {
    throw toApiError(response, json);
  }
  return json.data;
}

/** 受け取ったファイル */
export type DownloadedFile = {
  /** ファイルの中身（バイトのまま。先頭の BOM も残る） */
  blob: Blob;
  /** サーバーが決めたファイル名 */
  fileName: string;
};

/** 見出し Content-Disposition から、ファイル名を読む。日本語の名前は filename*=UTF-8''… に入っている */
function readFileName(disposition: string | null): string {
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition ?? '');
  if (encoded) {
    try {
      return decodeURIComponent(encoded[1].trim());
    } catch {
      // 戻せない形のときは、下の filename= を使う
    }
  }
  const plain = /filename\s*=\s*"([^"]*)"/i.exec(disposition ?? '');
  return plain?.[1] || 'download';
}

/**
 * ファイルを受け取る（GET。API が JSON ではなくファイルそのものを返すとき。API設計 2.6、詳細設計 common.md 11.3）。
 * 失敗は、ほかの呼び出しと同じく ApiError を投げる（401 はログイン画面に移す）。ファイルの保存は、呼んだ画面がする
 */
export async function apiDownload(path: string): Promise<DownloadedFile> {
  const response = await send('GET', path);
  if (!response.ok) {
    const json = await readApiResponse(response);
    if (response.status === 401) {
      unauthorizedHandler();
    }
    throw toApiError(response, json);
  }
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    // 本文を受け取る途中で切れた
    throw new ApiError(0, UNREADABLE_MESSAGE, null);
  }
  return { blob, fileName: readFileName(response.headers.get('Content-Disposition')) };
}

/** 読む（GET） */
export function apiGet<T>(path: string, options?: RequestOptions): Promise<T> {
  return request<T>('GET', path, undefined, options);
}

/** 作る・実行する（POST） */
export function apiPost<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
  return request<T>('POST', path, body, options);
}

/** 変える（PUT） */
export function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>('PUT', path, body);
}

/** 消す（DELETE） */
export function apiDelete<T>(path: string): Promise<T> {
  return request<T>('DELETE', path);
}
