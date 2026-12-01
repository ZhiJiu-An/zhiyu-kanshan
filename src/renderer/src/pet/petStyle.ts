/** 桌宠窗口的内联样式表。
 *  形象宽度 / 左右留白统一由 shared/petLayout 下发，这里只消费 CSS 变量。 */
export const PET_STYLE = `
.pet-root{position:relative;display:flex;flex-direction:column;justify-content:flex-end;width:100%;height:100%;}
.pet-root,.pet-root *{box-sizing:border-box;}
.pet-side-right{align-items:flex-end;padding-right:var(--pet-side-pad);}
.pet-side-left{align-items:flex-start;padding-left:var(--pet-side-pad);}
.pet-avatar-slot{position:relative;flex:none;width:var(--pet-avatar-w);display:flex;justify-content:center;transform-origin:50% 100%;}
.pet-micro-sway .pet-avatar-slot{animation:pet-sway 2.2s ease-in-out;}
.pet-micro-look .pet-avatar-slot{animation:pet-look 2.2s ease-in-out;}
.pet-micro-hop .pet-avatar-slot{animation:pet-hop .9s ease-in-out;}
.pet-dragging .pet-avatar-slot{transform:translateY(-6px) rotate(-1.2deg);transition:transform .15s ease;}
.pet-landing .pet-avatar-slot{animation:pet-land .52s cubic-bezier(.3,1.5,.6,1);}
.pet-hungry .pet-avatar-slot{filter:saturate(.72) brightness(.98);}
.pet-celebrate .pet-avatar-slot::after{content:'';position:absolute;inset:-14% -8% -4%;border-radius:50%;background:radial-gradient(circle at 50% 62%,rgba(255,205,92,.55),rgba(255,205,92,0) 68%);animation:pet-glow 2.3s ease-out;pointer-events:none;}
.pet-lv{position:absolute;right:-14px;bottom:4px;padding:1px 6px;border-radius:9px;background:rgba(255,255,255,.92);border:1px solid rgba(0,0,0,.08);font-size:10px;color:#8a6a1f;pointer-events:none;}
.pet-sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0;}
@keyframes pet-sway{0%,100%{transform:rotate(0)}30%{transform:rotate(-2.2deg)}65%{transform:rotate(1.6deg)}}
@keyframes pet-look{0%,100%{transform:translateX(0)}35%{transform:translateX(-4px)}70%{transform:translateX(4px)}}
@keyframes pet-hop{0%,100%{transform:translateY(0)}38%{transform:translateY(-7px)}62%{transform:translateY(0) scaleY(.97)}}
@keyframes pet-land{0%{transform:translateY(-6px) scale(1.02,.96)}60%{transform:translateY(0) scale(.99,1.03)}100%{transform:none}}
@keyframes pet-glow{0%{opacity:0;transform:scale(.9)}35%{opacity:1}100%{opacity:0;transform:scale(1.08)}}
html.reduce-motion .pet-avatar-slot{animation:none !important;transition:none !important;transform:none !important;filter:none !important;}
html.reduce-motion .pet-celebrate .pet-avatar-slot::after{display:none;}
/* 右键菜单：保持原生菜单的紧凑尺寸，只换成主窗口的蓝白配色 */
.pet-menu{position:absolute;bottom:calc(var(--pet-avatar-w) + 10px);width:188px;max-height:calc(100% - var(--pet-avatar-w) - 20px);overflow-y:auto;padding:5px;border:1px solid rgba(66,105,220,.16);border-radius:12px;background:#fff;box-shadow:0 10px 26px rgba(38,63,140,.16),0 1px 4px rgba(38,63,140,.08);animation:pet-menu-in .14s ease-out;}
.pet-menu::-webkit-scrollbar{width:0;}
.pet-menu-row{display:flex;align-items:center;gap:8px;width:100%;padding:4px 8px;border:0;border-radius:7px;background:transparent;font:inherit;font-size:12px;line-height:16px;color:#3d4a68;text-align:left;cursor:pointer;}
.pet-menu-row:hover{background:#f2f6ff;color:#2f56c8;}
.pet-menu-row .grow{flex:1;min-width:0;display:flex;align-items:center;gap:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.pet-menu-row .kbd{font-size:10px;color:#a9b4c6;}
.pet-menu-static{cursor:default;}
.pet-menu-static:hover{background:transparent;color:#3d4a68;}
.pet-menu-sep{height:1px;background:#edf1f7;margin:4px 3px;}
.pet-menu-seg{display:flex;border:1px solid rgba(66,105,220,.16);border-radius:7px;overflow:hidden;}
.pet-menu-seg button{border:0;background:transparent;font:inherit;font-size:10.5px;padding:1px 7px;color:#7a86a0;cursor:pointer;}
.pet-menu-seg button.on{background:#4269dc;color:#fff;}
.pet-menu-switch{position:relative;flex:none;width:24px;height:14px;margin-left:auto;border-radius:999px;background:#dbe3f1;transition:background .15s;}
.pet-menu-switch::after{content:'';position:absolute;top:2px;left:2px;width:10px;height:10px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.15);transition:transform .15s;}
.pet-menu-switch.on{background:#4269dc;}
.pet-menu-switch.on::after{transform:translateX(10px);}
.pet-menu-danger{color:#c0563f;}
.pet-menu-danger:hover{background:#fdf3f0;color:#b3462f;}
.pet-input::placeholder{color:#a9b4c6;}
.pet-input:focus{border-color:#4269dc;background:#fff;box-shadow:0 0 0 3px rgba(66,105,220,.12);}
@keyframes pet-menu-in{from{opacity:0;transform:translateY(6px) scale(.98)}to{opacity:1;transform:none}}
html.reduce-motion .pet-menu{animation:none;}
`
