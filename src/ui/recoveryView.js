export function renderSaveRecovery(info, { onDownload, onPrevious, onHome }) {
  const view = document.createElement("section");
  view.className = "save-recovery";
  view.setAttribute("role", "alert");
  const title = document.createElement("h1"); title.textContent = "行旅存档需要恢复";
  const description = document.createElement("p");
  description.textContent = "这份存档含有当前版本无法读取的内容。原始存档已保留，尚未覆盖。";
  const reason = document.createElement("p"); reason.className = "save-recovery-reason"; reason.textContent = info.reason;
  const status = document.createElement("p"); status.textContent = info.notice || (info.backupKey ? "已验证原档备份，可以安全选择恢复方式。" : "请先下载原始存档，再释放浏览器存储空间。" );
  const actions = document.createElement("div"); actions.className = "save-recovery-actions";
  const button = (label, action, disabled = false) => {
    const node = document.createElement("button"); node.type = "button"; node.textContent = label;
    node.disabled = disabled; node.addEventListener("click", action); return node;
  };
  actions.append(button("下载原始存档", onDownload));
  if (info.previousAvailable) actions.append(button("恢复上次有效存档", onPrevious));
  actions.append(button(info.canPreserveMeta ? "保留修行，返回山门" : "新建存档，保留原档备份", onHome, !info.backupKey));
  view.append(title, description, reason, status, actions);
  return view;
}
