import React from "react";
import { ArrowLeft, KeyRound, LogIn, LogOut, Moon, Sun } from "lucide-react";
import CpcLogo from "../ui/CpcLogo";

// Chỉ trình bày: quyền, phiên đăng nhập và các thao tác vẫn do AppShell quản lý.
export default function AppHeader({ title, context, user, roleLabel, theme, onToggleTheme, onPassword, onLogout, onLogin, onBack, tools, status, health }) {
  const themeLabel = theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối";
  return (
    <header className="bms-header">
      <div className="bms-header-main">
        <div className="bms-header-heading">
          {onBack && <button type="button" onClick={onBack} className="bms-icon-button" aria-label="Quay lại trang trước" title="Quay lại trang trước"><ArrowLeft size={18} aria-hidden="true" /></button>}
          <div className="bms-header-logo"><CpcLogo className="h-9 w-9" /></div>
          <div className="min-w-0">
            <p className="bms-page-context"><span>{context || "BMS"}</span><span aria-hidden="true">/</span><span>Phòng sạch</span></p>
            <h1 id="bms-page-heading" tabIndex={-1} className="bms-page-title text-strong">{title}</h1>
          </div>
        </div>
        <div className="bms-header-actions">
          <button type="button" onClick={onToggleTheme} className="bms-icon-button bms-theme-button" title={themeLabel} aria-label={themeLabel}>
            {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          {user ? (
            <div className="bms-account">
              <span className="bms-account-avatar" aria-hidden="true">{user.name?.trim().charAt(0) || "?"}</span>
              <div className="bms-account-name" title={`${user.name} · ${roleLabel || user.role || ""}`}>
                <p className="bms-account-title">{user.name}</p>
                <p className="bms-account-role">{roleLabel || user.role}</p>
              </div>
              <button type="button" onClick={onPassword} className="bms-icon-button" aria-label="Đổi mật khẩu" title="Đổi mật khẩu"><KeyRound size={17} aria-hidden="true" /></button>
              <button type="button" onClick={onLogout} className="bms-icon-button" aria-label="Đăng xuất" title="Đăng xuất"><LogOut size={17} aria-hidden="true" /></button>
            </div>
          ) : <button type="button" onClick={onLogin} className="bms-login-button" aria-label="Đăng nhập"><LogIn size={17} aria-hidden="true" />Đăng nhập</button>}
        </div>
      </div>
      {tools && <div className="bms-header-tools">{tools}</div>}
      {(status || health) && <div className="bms-header-status" role="group" aria-label="Trạng thái dữ liệu">
        <div className="bms-header-status-summary">{status}</div>
        {health && <div className="bms-header-health">{health}</div>}
      </div>}
    </header>
  );
}
