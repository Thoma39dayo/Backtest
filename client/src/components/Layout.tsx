import { NavLink, Outlet } from "react-router-dom";
import { useAppInfo } from "@lark-apaas/client-toolkit/hooks/useAppInfo";
import { Image } from '@client/src/components/ui/image';

const TABS = [
  { to: "/strategy", label: "策略配置" },
  { to: "/data", label: "数据管理" },
  { to: "/backtest", label: "回测" },
  { to: "/regression", label: "回归测试" },
  { to: "/compare", label: "基准对比" },
];

const Layout = () => {
  const appInfo = useAppInfo();
  const appName = appInfo?.appName ?? "";
  const appLogo = appInfo?.appLogo ?? "";

  return (
    <div className="flex min-h-screen w-full flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 shrink-0 items-center gap-2">
            {appLogo ? (
              <Image src={appLogo} alt="" className="h-6 w-6 rounded-sm object-cover" />
            ) : null}
            <span className="font-display truncate text-[15px] font-semibold">
              {appName || "Martin Luk 策略实验室"}
            </span>
          </div>
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `relative whitespace-nowrap rounded-md px-3 py-1.5 text-sm transition-colors ${
                    isActive
                      ? "bg-accent font-medium text-primary"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {tab.label}
                    {isActive ? (
                      <span className="absolute inset-x-2 -bottom-[9px] h-0.5 rounded-full bg-primary" />
                    ) : null}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
};

export default Layout;
