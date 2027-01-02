// URLと画面の対応表（CLAUDE.md 4.3、詳細設計 common.md 11.2）。
// 画面を足すときは、children に1行足す（CLAUDE.md 9章：2人で共有するファイル）。
import type { RouteObject } from 'react-router';
import { RequireLogin } from './common/auth/RequireLogin';
import { AppLayout } from './common/components/AppLayout';
import { ErrorPage, RouteErrorPage } from './common/components/ErrorPage';
import { TopPlaceholderPage } from './common/components/TopPlaceholderPage';
import { LoginPage } from './features/auth/pages/LoginPage';
import { PasswordChangePage } from './features/auth/pages/PasswordChangePage';
import { PasswordResetRequestPage } from './features/auth/pages/PasswordResetRequestPage';
import { PasswordSetPage } from './features/auth/pages/PasswordSetPage';
import { CategoryListPage } from './features/equipment/category/pages/CategoryListPage';
import { ConfirmationUpdatePage } from './features/equipment/management/pages/ConfirmationUpdatePage';
import { EquipmentDetailPage } from './features/equipment/management/pages/EquipmentDetailPage';
import { EquipmentFormPage } from './features/equipment/management/pages/EquipmentFormPage';
import { EquipmentImportPage } from './features/equipment/management/pages/EquipmentImportPage';
import { EquipmentListPage } from './features/equipment/management/pages/EquipmentListPage';
import { LoanHistoryPage } from './features/equipment/management/pages/LoanHistoryPage';
import { LoanImportPage } from './features/equipment/management/pages/LoanImportPage';
import { BorrowPage } from './features/equipment/mine/pages/BorrowPage';
import { MyEquipmentPage } from './features/equipment/mine/pages/MyEquipmentPage';
import { ReminderHistoryPage } from './features/equipment/reminder/pages/ReminderHistoryPage';
import { RoleFormPage } from './features/role/pages/RoleFormPage';
import { RoleListPage } from './features/role/pages/RoleListPage';
import { UserImportPage } from './features/user/pages/UserImportPage';

/** 開発とテストのときだけ開ける画面（npm run build で組み立てた画面には入らない。common.md 11.7） */
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '_dev/components',
        lazy: async () => ({ Component: (await import('./dev/ComponentSamplePage')).ComponentSamplePage }),
      },
      {
        // 画面を描く途中で不具合が起きたときに S-19 が出ることを、テストで確かめるための画面（common.md 11.10）
        path: '_dev/crash',
        lazy: async () => ({ Component: (await import('./dev/CrashSamplePage')).CrashSamplePage }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  {
    path: '/',
    Component: AppLayout,
    children: [
      {
        // 画面を描く途中で不具合が起きたら、ヘッダーを残したまま S-19（システムの不具合）を出す（common.md 11.10）
        ErrorBoundary: RouteErrorPage,
        children: [
          // ログイン前に開ける画面
          { path: 'login', Component: LoginPage },
          { path: 'password-reset', Component: PasswordResetRequestPage },
          { path: 'password-set', Component: PasswordSetPage },
          // ログインが要る画面（ログインしていなければ /login?redirect=… に移る。画面設計 1.4）
          {
            Component: RequireLogin,
            children: [
              // 仮のトップ画面。S-05・S-07 ができたら、ログイン後の最初の画面（A-03 の homePage）に置き換える
              { index: true, Component: TopPlaceholderPage },
              { path: 'password-change', Component: PasswordChangePage },
              { path: 'categories', Component: CategoryListPage },
              { path: 'my-equipment', Component: MyEquipmentPage },
              { path: 'borrow', Component: BorrowPage },
              { path: 'equipment', Component: EquipmentListPage },
              { path: 'equipment/new', Component: EquipmentFormPage },
              { path: 'equipment/:id', Component: EquipmentDetailPage },
              { path: 'equipment/:id/edit', Component: EquipmentFormPage },
              { path: 'loans', Component: LoanHistoryPage },
              { path: 'equipment/confirm', Component: ConfirmationUpdatePage },
              { path: 'reminders', Component: ReminderHistoryPage },
              { path: 'roles', Component: RoleListPage },
              { path: 'roles/new', Component: RoleFormPage },
              { path: 'roles/:id/edit', Component: RoleFormPage },
              { path: 'users/import', Component: UserImportPage },
              { path: 'equipment/import', Component: EquipmentImportPage },
              { path: 'loans/import', Component: LoanImportPage },
            ],
          },
          ...devRoutes,
          // どの画面にも当たらないとき：S-19（ページが見つからない）
          { path: '*', element: <ErrorPage kind="notFound" /> },
        ],
      },
    ],
  },
];
