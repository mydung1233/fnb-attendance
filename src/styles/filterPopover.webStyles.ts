import { theme } from './theme';

const { colors } = theme;

export const filterPopoverCss = `
.fnb-filter-trigger {
  display: inline-flex; box-sizing: border-box; align-items: center; justify-content: space-between;
  gap: 8px; min-height: 38px; min-width: 0; max-width: 100%; padding: 0 10px; background: ${colors.white};
  border: 1px solid ${colors.border}; border-radius: 8px; color: ${colors.navy}; cursor: pointer;
  font: 700 13px system-ui, sans-serif; text-align: left;
}
.fnb-filter-trigger span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fnb-filter-trigger:hover, .fnb-filter-trigger[aria-expanded=true] { background: ${colors.lightBlue}; border-color: ${colors.action}; }
.fnb-filter-trigger:focus-visible { outline: 2px solid ${colors.action}; outline-offset: 2px; }
.fnb-filter-trigger:disabled { opacity: .55; cursor: default; }
.fnb-filter-panel {
  position: fixed; box-sizing: border-box; z-index: 1100; overflow: auto; overscroll-behavior: contain;
  background: ${colors.white}; color: ${colors.navy}; border: 1px solid ${colors.border}; border-radius: 10px;
  box-shadow: 0 8px 20px rgba(15, 76, 70, 0.14); outline: none;
}
.fnb-filter-content { padding: 5px; }
`;
