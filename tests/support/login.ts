// 画面のテストでログインするための部品（詳細設計 auth/S-01_ログイン.md）。
// 開発用のユーザ（Server の db/devdata。詳細設計 common.md 4章）を使う
import { expect, type Page } from '@playwright/test';

/** 開発用のユーザ（パスワードは開発とテストのためだけのもの） */
export const DEV_USERS = {
  soumu: { email: 'soumu@example.com', name: '開発 総務' },
  ippan: { email: 'ippan@example.com', name: '開発 一般' },
} as const;

export const DEV_PASSWORD = 'devpass-1234';

/** ログイン画面で、メールアドレスとパスワードを入れて「ログイン」を押す */
export async function fillAndLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('メールアドレス').fill(email);
  await page.getByLabel('パスワード', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'ログイン', exact: true }).click();
}

/**
 * ログインしたあとの最初の画面が出て、読み込みが終わるまで待つ。
 * 一般社員は、最初の画面（/）が /my-equipment に移り、一覧（B-01）を読む（ZPOP-442）。
 * 総務は、最初の画面（/）が /equipment（S-07）に移り、一覧（C-01）を読む（ZPOP-346）。
 * その読み込みの途中でテストが先へ進むと、クッキーの読み取りや、API の偽物の差し替えと重なるため。
 * 画面の状態（見出しが出て、読み込み中の印が消える）で待つ。networkidle は、開発用のサーバー（Vite）のつなぎっぱなしの
 * 通信があると、いつまでも成り立たないので使わない。
 */
export async function waitForFirstScreen(page: Page, user: keyof typeof DEV_USERS): Promise<void> {
  if (user === 'ippan') {
    await expect(page).toHaveURL('/my-equipment');
    await expect(page.getByRole('heading', { name: '自分の備品' })).toBeVisible();
    await expect(page.getByTestId('my-equipment-loading')).toHaveCount(0);
  } else {
    await expect(page).toHaveURL('/equipment');
    await expect(page.getByRole('heading', { name: '備品一覧' })).toBeVisible();
    await expect(page.getByTestId('equipment-loading')).toHaveCount(0);
  }
}

/** ログイン画面を開いてログインし、ヘッダーに氏名が出るまで待つ */
export async function loginAs(page: Page, user: keyof typeof DEV_USERS): Promise<void> {
  await page.goto('/login');
  await fillAndLogin(page, DEV_USERS[user].email, DEV_PASSWORD);
  await expect(page.getByTestId('header-user')).toHaveText(DEV_USERS[user].name);
  await waitForFirstScreen(page, user);
}
