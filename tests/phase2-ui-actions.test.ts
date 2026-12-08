import fs from 'node:fs';
import path from 'node:path';

function readAppFile(...parts: string[]) {
  return fs.readFileSync(path.join(process.cwd(), 'app', ...parts), 'utf8');
}

describe('Phase 2 navigation and action contracts', () => {
  test('management list actions navigate to existing create/detail routes', () => {
    const branches = fs.readFileSync('src/components/branches/BranchListScreen.tsx', 'utf8');
    expect(readAppFile('branches', 'index.tsx')).toContain('BranchListScreen');
    expect(readAppFile('branches', 'new.tsx')).toContain('NewBranchScreen');
    expect(readAppFile('branches', '[id].tsx')).toContain('BranchDetailScreen');
    const employees = fs.readFileSync('src/hrm/EmployeeListScreen.tsx', 'utf8');
    expect(readAppFile('employees', 'index.tsx')).toContain('EmployeeListScreen');
    expect(readAppFile('employees', 'new.tsx')).toContain('NewEmployeeScreen');
    expect(readAppFile('employees', '[id].tsx')).toContain('EmployeeDetailScreen');
    expect(branches).toContain("router.push('/branches/new')");
    expect(branches).toContain('router.push(`/branches/${branch.id}`)');
    expect(employees).toContain("router.push('/employees/new')");
    expect(employees).toContain('router.push(`/employees/${item.user_id}`)');
    expect(branches).not.toContain('<Link');
    expect(employees).not.toContain('<Link');
  });

  test('forms have real submit handlers and preserve validation/service contracts', () => {
    const newBranch = fs.readFileSync('src/components/branches/NewBranchScreen.tsx', 'utf8');
    const newEmployee = fs.readFileSync('src/hrm/NewEmployeeScreen.tsx', 'utf8');
    expect(newBranch).toContain('validateBranchDraft');
    expect(newBranch).toContain('createBranch');
    expect(newBranch).toContain('onPress={() => void save()}');
    expect(newEmployee).toContain('createEmployee');
    expect(newEmployee).toContain('onPress={() => void save()}');
    expect(newEmployee).toContain("roles={['ADMIN']}");
  });

  test('edit and deactivate controls are wired to existing actions', () => {
    const branchDetail = fs.readFileSync('src/components/branches/BranchDetailScreen.tsx', 'utf8');
    const employeeDetail = fs.readFileSync('src/hrm/EmployeeDetailScreen.tsx', 'utf8');
    expect(branchDetail).toContain('updateBranch');
    expect(branchDetail).toContain('onPress={() => void save()}');
    expect(employeeDetail).toContain('updateEmployee');
    expect(employeeDetail).toContain('assignEmployeeToBranch');
    expect(employeeDetail).toContain('Không xóa dữ liệu nhân viên.');
  });
});
