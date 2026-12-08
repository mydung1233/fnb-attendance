export type EmploymentType = 'FULL_TIME' | 'PART_TIME';

export type Branch = {
  id: string;
  branch_code: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  attendance_radius_m: number;
  is_active: boolean;
  wifi_public_ipv4: string | null;
  wifi_verification_enabled: boolean;
};

export type Department = {
  id: string; code: string; name: string; description: string | null;
  is_active: boolean; created_at: string; updated_at: string;
};

export type EmployeeDirectoryRow = {
  user_id: string;
  email: string;
  full_name: string | null;
  role: 'ADMIN' | 'MANAGER' | 'EMPLOYEE';
  employee_code: string;
  phone: string | null;
  employment_type: EmploymentType;
  start_date: string;
  is_active: boolean;
  branch_id: string | null;
  branch_code: string | null;
  branch_name: string | null;
  department_id?: string | null;
  department_name?: string | null;
};
