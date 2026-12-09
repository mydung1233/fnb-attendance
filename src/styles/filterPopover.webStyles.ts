export const filterPopoverCss = `
.fnb-filter-trigger {
  display: inline-flex; box-sizing: border-box; align-items: center; justify-content: space-between;
  gap: 8px; min-height: 38px; min-width: 0; max-width: 100%; padding: 0 10px; background: #fff;
  border: 1px solid #dce5ec; border-radius: 6px; color: #15395e; cursor: pointer;
  font: 700 13px system-ui, sans-serif; text-align: left;
}
.fnb-filter-trigger span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fnb-filter-trigger:hover, .fnb-filter-trigger[aria-expanded=true] { background: #e6f0f7; border-color: #1063a1; }
.fnb-filter-trigger:focus-visible { outline: 2px solid #1063a1; outline-offset: 2px; }
.fnb-filter-trigger:disabled { opacity: .55; cursor: default; }
.fnb-filter-panel {
  position: fixed; box-sizing: border-box; z-index: 1100; overflow: auto; overscroll-behavior: contain;
  background: white; color: #15395e; border: 1px solid #dce5ec; border-radius: 8px;
  box-shadow: 0 6px 18px #15395e26; outline: none;
}
.fnb-filter-content { padding: 5px; }
`;
