/**
 * 登入後的主版面：頂部導覽列 + 內容區。
 * 響應式設計，桌機/平板/手機皆可用。
 */
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { logout } from '../services/authService';
import { APP_BUILD_TIME, APP_NAME, APP_VERSION } from '../config/constants';
import { Button } from './ui';

export function Layout() {
  const { user, isAdmin, canUseTasks } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      // 登出失敗極少見；仍導回登入頁並在主控台留存訊息。
      console.error(error);
      navigate('/login', { replace: true });
    }
  }

  const navItemClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-slate-800 text-white' : 'text-slate-600 hover:bg-slate-100'
    }`;

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <span className="text-lg font-bold text-slate-800">{APP_NAME}</span>
          {/* 手機上選單自成一列、放在最下面，否則被擠成一直排、佔掉半個畫面。 */}
          <nav className="order-last flex basis-full flex-wrap items-center gap-1 sm:order-none sm:flex-1 sm:basis-0">
            {/*
              業務管理的入口對「解鎖專用」「救護科管理者」帳號一律不顯示——那種帳號連資料都讀不到，
              放著只會讓人點進去看到一頁空的（權限最終防線仍在 Firestore 規則）。
            */}
            {canUseTasks && (
              <>
                <NavLink to="/" end className={navItemClass}>
                  首頁
                </NavLink>
                <NavLink to="/categories" className={navItemClass}>
                  屬性管理
                </NavLink>
                <NavLink to="/templates" className={navItemClass}>
                  待辦公版
                </NavLink>
                <NavLink to="/records" className={navItemClass}>
                  數據紀錄
                </NavLink>
              </>
            )}
            {/* 解鎖工單：三種角色都用得到，因此永遠顯示。 */}
            <NavLink to="/unlock" className={navItemClass}>
              解鎖工單
            </NavLink>
            {/* 測試用傷票領取：同樣三種角色都用得到。 */}
            <NavLink to="/triage-tags" className={navItemClass}>
              測試用傷票領取
            </NavLink>
            {/* 小工具：三種角色都看得到（非管理員只有 PDF 工具，頁面內判斷）。 */}
            <NavLink to="/tools" className={navItemClass}>
              小工具
            </NavLink>
            {/* 使用者管理僅管理員可見（權限最終防線仍在 Firestore 規則）。 */}
            {isAdmin && (
              <NavLink to="/users" className={navItemClass}>
                使用者管理
              </NavLink>
            )}
          </nav>
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <span
              className="hidden font-mono text-xs text-slate-400 sm:inline"
              title={APP_BUILD_TIME ? `建置時間：${APP_BUILD_TIME}` : undefined}
            >
              v{APP_VERSION}
            </span>
            <span className="hidden sm:inline">
              {user?.displayName}
              {isAdmin && <span className="ml-1 text-xs text-slate-400">（管理員）</span>}
            </span>
            <Button variant="ghost" onClick={handleLogout}>
              登出
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
