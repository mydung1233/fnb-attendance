import type { AppRole } from '@/src/auth/rbac';
import type { IconName } from './UI';

const roles = ['ADMIN', 'MANAGER', 'EMPLOYEE'] as const;
const management = ['ADMIN', 'MANAGER'] as const;
const personal = ['MANAGER', 'EMPLOYEE'] as const;

export type TaskLink = {
  href: '/employees' | '/schedules' | '/my-schedule' | '/availability' | '/my-tasks' | '/requests' | '/supplemental-attendance' | '/attendance-overview'
    | '/payroll' | '/my-payslips' | '/timesheet' | '/attendance-history' | '/branches' | '/shifts' | '/departments' | '/account' | '/face-enrollment'
    | '/attendance-settings' | '/availability-settings' | '/newsfeed';
  label: string;
  description: string;
  icon: IconName;
  matches?: string[];
  roles: readonly AppRole[];
};

const sections: { title: string; tasks: TaskLink[] }[] = [
  { title: 'Quản lý nhân sự', tasks: [
    { href: '/employees', label: 'Nhân viên', description: 'Tra cứu hồ sơ và phân công chi nhánh.', icon: 'people-outline', roles: management },
  ] },
  { title: 'Lịch làm việc và yêu cầu', tasks: [
    { href: '/schedules', label: 'Lịch làm việc', description: 'Xếp lịch tuần, phân nhân viên và giao việc.', icon: 'calendar-outline', roles: management, matches: ['/assign-employees'] },
    { href: '/my-schedule', label: 'Lịch cá nhân', description: 'Xem ca làm và chi tiết lịch của bạn.', icon: 'calendar-number-outline', roles: personal, matches: ['/shift-details', '/shift-request'] },
    { href: '/availability', label: 'Đăng ký lịch rảnh', description: 'Chọn các mẫu ca bạn có thể làm theo tuần.', icon: 'calendar-outline', roles: ['EMPLOYEE'] },
    { href: '/availability', label: 'Lịch rảnh nhân viên', description: 'Xem lịch rảnh theo tuần trong phạm vi chi nhánh.', icon: 'calendar-number-outline', roles: management },
    { href: '/my-tasks', label: 'Công việc của ca', description: 'Theo dõi việc được giao trong ca.', icon: 'checkbox-outline', roles: personal },
    { href: '/requests', label: 'Trung tâm yêu cầu', description: 'Theo dõi và xử lý yêu cầu theo quyền.', icon: 'document-text-outline', roles, matches: ['/request-details'] },
  ] },
  { title: 'Báo cáo và chấm công', tasks: [
    { href: '/supplemental-attendance', label: 'Yêu cầu bổ sung chấm công', description: 'Bổ sung giờ vào, giờ ra, giờ làm thêm hoặc ca làm.', icon: 'document-text-outline', roles: personal },
    { href: '/attendance-overview', label: 'Bảng chấm công', description: 'Đối chiếu dữ liệu theo chi nhánh và ngày.', icon: 'time-outline', roles: management },
    { href: '/payroll', label: 'Bảng lương', description: 'Đối chiếu lương theo tháng và chi nhánh.', icon: 'wallet-outline', roles: management },
    { href: '/my-payslips', label: 'Phiếu lương của tôi', description: 'Xem lương tạm tính và phiếu lương đã chốt.', icon: 'receipt-outline', roles: personal },
    { href: '/timesheet', label: 'Hiệu quả làm việc', description: 'Xem giờ công và kết quả theo tháng.', icon: 'stats-chart-outline', roles },
    { href: '/attendance-history', label: 'Lịch sử chấm công', description: 'Tra cứu thời gian và trạng thái chấm công.', icon: 'reader-outline', roles },
  ] },
  { title: 'Truyền thông nội bộ', tasks: [
    { href: '/newsfeed', label: 'Bảng tin nội bộ', description: 'Đọc các bài viết và thông báo nội bộ.', icon: 'megaphone-outline', roles },
  ] },
  { title: 'Danh mục', tasks: [
    { href: '/departments', label: 'Bộ phận', description: 'Quản lý danh mục bộ phận vận hành.', icon: 'layers-outline', roles: ['ADMIN'] },
    { href: '/branches', label: 'Chi nhánh', description: 'Xem địa điểm và cấu hình chấm công.', icon: 'business-outline', roles: management },
    { href: '/shifts', label: 'Mẫu ca', description: 'Xem khung giờ và thời gian nghỉ của ca.', icon: 'albums-outline', roles: management },
  ] },
  { title: 'Cài đặt', tasks: [
    { href: '/account', label: 'Tài khoản', description: 'Xem hồ sơ và thông tin bảo mật.', icon: 'person-circle-outline', roles, matches: ['/personal-profile'] },
    { href: '/face-enrollment', label: 'Đăng ký khuôn mặt', description: 'Xem và quản lý trạng thái đăng ký.', icon: 'shield-checkmark-outline', roles: personal },
    { href: '/attendance-settings', label: 'Cấu hình chấm công', description: 'Đặt khung giờ và dung sai cho toàn hệ thống.', icon: 'time-outline', roles: ['ADMIN'] },
    { href: '/availability-settings', label: 'Cấu hình lịch rảnh', description: 'Đặt ngày và giờ đóng đăng ký lịch rảnh hằng tuần.', icon: 'calendar-outline', roles: ['ADMIN'] },
  ] },
];

export function taskGroupsFor(role: AppRole) {
  return sections.map(group => ({ ...group, tasks: group.tasks.filter(task => task.roles.includes(role)) }))
    .filter(group => group.tasks.length);
}

export function activeTask(path: string, task: TaskLink, role: AppRole) {
  const matches = (href: string) => path === href || path.startsWith(href + '/');
  if (role === 'ADMIN' && matches('/shift-details')) return task.href === '/schedules';
  return matches(task.href) || !!task.matches?.some(matches);
}

export const roleNames: Record<AppRole, string> = { ADMIN: 'Quản trị viên', MANAGER: 'Quản lý', EMPLOYEE: 'Nhân viên' };
