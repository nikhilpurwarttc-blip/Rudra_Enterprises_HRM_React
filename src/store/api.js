import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { clearCredentials, selectToken } from './authSlice';
import { API_CONFIG } from '../config/config';
import { recordApiResponse } from '../utils/performance';
import { toEmployeeRequestBody } from './employeeRequestBody';

const fetchTimings = new Map();

const toEmployeeDocumentRequestBody = (body) => {
  const formData = new FormData();
  Object.entries(body).forEach(([key, value]) => {
    if (value !== null && value !== undefined && value !== '') formData.append(key, value);
  });
  return formData;
};

const getFetchUrl = (input) => (typeof input === 'string' ? input : input.url);

const timedFetch = async (input, init) => {
  if (!import.meta.env.DEV) return fetch(input, init);

  const fetchStartedAt = performance.now();
  const response = await fetch(input, init);
  const responseReceivedAt = performance.now();
  const url = getFetchUrl(input);
  const timings = fetchTimings.get(url) ?? [];
  timings.push({ fetchStartedAt, responseReceivedAt });
  fetchTimings.set(url, timings);
  return response;
};

const rawBaseQuery = fetchBaseQuery({
  ...API_CONFIG,
  fetchFn: timedFetch,
  prepareHeaders: (headers, { getState, arg }) => {
    API_CONFIG.prepareHeaders(headers);
    if (arg?.body instanceof FormData) headers.delete('content-type');
    const token = selectToken(getState());
    if (token) headers.set('authorization', `Bearer ${token}`);
    return headers;
  },
});

const buildSearchQuery = (resource, value) => {
  const params = {};
  const payload = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const search = String(payload.search ?? '').trim();
  const page = Number(payload.page ?? payload.currentPage ?? 1) || 1;
  const perPage = Number(payload.per_page ?? payload.perPage ?? 15) || 15;

  if (search) params.search = search;
  if (payload.plant_id !== undefined && payload.plant_id !== null && payload.plant_id !== '') params.plant_id = payload.plant_id;
  if (payload.approval_status !== undefined && payload.approval_status !== null && payload.approval_status !== '') {
    params.approval_status = payload.approval_status;
  }
  if (payload.status !== undefined && payload.status !== null && payload.status !== '') {
    params.status = payload.status;
  }
  if (Array.isArray(payload.ids)) {
    params['ids[]'] = payload.ids.filter((id) => id !== null && id !== undefined && id !== '');
  } else if (payload.ids !== undefined && payload.ids !== null && payload.ids !== '') {
    params['ids[]'] = Array.isArray(payload.ids) ? payload.ids : [payload.ids];
  }
  if (payload.all !== undefined) params.all = payload.all;
  if (page) params.page = page;
  if (perPage) params.per_page = perPage;

  return { url: resource, params };
};

const timedBaseQuery = async (args, api, extraOptions) => {
  const result = await rawBaseQuery(args, api, extraOptions);

  if (import.meta.env.DEV) {
    const request = typeof args === 'string' ? { url: args, method: 'GET' } : args;
    const requestUrl = `${API_CONFIG.baseUrl}${request.url}`;
    const timings = fetchTimings.get(requestUrl) ?? [];
    const responseTiming = timings.shift();
    if (timings.length === 0) fetchTimings.delete(requestUrl);
    const responseReceivedAt = responseTiming?.responseReceivedAt ?? performance.now();
    const durationMs = responseTiming
      ? responseTiming.responseReceivedAt - responseTiming.fetchStartedAt
      : null;
    const endpointName = api.endpoint ?? 'unknown';

    recordApiResponse(endpointName, responseReceivedAt);
    console.groupCollapsed(`[API] ${endpointName} ${request.method ?? 'GET'} ${request.url}`);
    console.log(JSON.stringify({
      endpoint: endpointName,
      method: request.method ?? 'GET',
      url: request.url,
      fetchDurationMs: durationMs == null ? 'unavailable' : Number(durationMs.toFixed(2)),
      resultAvailableAt: performance.now(),
      status: result.meta?.response?.status ?? result.error?.status ?? 'unknown',
      responseReceivedAt,
      ok: !result.error,
    }));
    console.groupEnd();
  }

  return result;
};

export const api = createApi({
  reducerPath: 'api',
  baseQuery: timedBaseQuery,
  refetchOnFocus: true,
  refetchOnReconnect: true,
  tagTypes: ['User', 'Users', 'Employee', 'EmployeeDocument', 'EmployeeBankAccount', 'EmployeeAdvance', 'EmployeeSalary', 'Attendance', 'PlantShutdown', 'MaintenanceRecord', 'SalaryReport', 'PayrollPaymentDetails', 'PayrollPaymentAccounts', 'Role', 'Permission', 'Shift', 'Charge', 'Plant', 'Department', 'Holiday', 'Designation', 'Dashboard'],
  endpoints: (builder) => ({
    login: builder.mutation({
      query: (credentials) => ({ url: '/login', method: 'POST', body: credentials }),
    }),
    logout: builder.mutation({
      query: () => ({ url: '/logout', method: 'POST' }),
      invalidatesTags: ['User'],
    }),
    getUser: builder.query({
      query: () => '/user',
      providesTags: ['User'],
      async onQueryStarted(_, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
        } catch (error) {
          if (error?.error?.status === 401) dispatch(clearCredentials());
        }
      },
    }),
    getDashboard: builder.query({
      query: (params = {}) => {
        const searchParams = new URLSearchParams();
        Object.entries(params).forEach(([key, value]) => {
          if (value === undefined || value === null || value === '') return;
          if (key === 'plant_ids' && Array.isArray(value)) {
            value.forEach((plantId) => searchParams.append('plant_ids[]', String(plantId)));
            return;
          }
          searchParams.set(key, String(value));
        });

        const queryString = searchParams.toString();
        return { url: queryString ? `/dashboard?${queryString}` : '/dashboard' };
      },
      providesTags: ['Dashboard', 'Employee', 'Attendance', 'SalaryReport', 'EmployeeAdvance', 'PlantShutdown', 'MaintenanceRecord', 'Plant', 'Department', 'Designation', 'Shift', 'Charge', 'Holiday'],
    }),

    // Users
    getUsers: builder.query({
      query: (arg) => buildSearchQuery('/users', arg),
      providesTags: ['Users'],
    }),
    getUserById: builder.query({
      query: (id) => `/users/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Users', id }],
    }),
    createUser: builder.mutation({
      query: (body) => ({ url: '/users', method: 'POST', body }),
      invalidatesTags: ['Users'],
    }),
    updateUser: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/users/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Users', 'User'],
    }),
    deleteUser: builder.mutation({
      query: (id) => ({ url: `/users/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Users'],
    }),

    // Employees
    getEmployees: builder.query({
      query: (arg) => buildSearchQuery('/employees', arg),
      providesTags: ['Employee'],
      keepUnusedDataFor: 120,
    }),
    getEmployeeById: builder.query({
      query: (id) => `/employees/${id}`,
      providesTags: (_result, _error, id) => [{ type: 'Employee', id }],
      keepUnusedDataFor: 120,
    }),
    getEmployeeAttendance: builder.query({
      query: ({ employeeId, ...params }) => ({ url: `/employees/${employeeId}/attendance`, params }),
      providesTags: ['Attendance'],
      keepUnusedDataFor: 120,
    }),
    createEmployee: builder.mutation({
      query: (body) => ({ url: '/employees', method: 'POST', body: toEmployeeRequestBody(body) }),
      invalidatesTags: ['Employee', 'SalaryReport'],
    }),
    updateEmployee: builder.mutation({
      query: ({ id, ...body }) => {
        const requestBody = toEmployeeRequestBody(body, 'PUT');
        return { url: `/employees/${id}`, method: requestBody instanceof FormData ? 'POST' : 'PUT', body: requestBody };
      },
      invalidatesTags: ['Employee', 'SalaryReport'],
    }),
    approveEmployee: builder.mutation({
      query: (id) => ({ url: `/employees/${id}/approve`, method: 'POST' }),
      invalidatesTags: ['Employee'],
    }),
    rejectEmployee: builder.mutation({
      query: ({ id, reason }) => ({ url: `/employees/${id}/reject`, method: 'POST', body: { reason } }),
      invalidatesTags: ['Employee'],
    }),
    deleteEmployee: builder.mutation({
      query: (id) => ({ url: `/employees/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Employee'],
    }),
    getEmployeeSalaryHistory: builder.query({
      query: (employeeId) => `/employees/${employeeId}/salaries`,
      providesTags: (_result, _error, employeeId) => [{ type: 'EmployeeSalary', id: employeeId }],
    }),
    createEmployeeSalary: builder.mutation({
      query: (body) => ({ url: '/employee-salaries', method: 'POST', body }),
      invalidatesTags: (_result, _error, body) => [
        { type: 'EmployeeSalary', id: body.employee_id },
        'SalaryReport',
      ],
    }),
    updateEmployeeSalary: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/employee-salaries/${id}`, method: 'PUT', body }),
      invalidatesTags: ['EmployeeSalary', 'SalaryReport'],
    }),
    getAttendanceFilters: builder.query({
      query: () => '/attendances/filters',
      providesTags: ['Plant', 'Department', 'Shift', 'Charge', 'Role'],
    }),
    getPlantShutdowns: builder.query({
      query: (filters = {}) => ({ url: '/plant-shutdowns', params: filters }),
      providesTags: ['PlantShutdown'],
    }),
    getMaintenanceRecords: builder.query({
      query: (filters = {}) => ({ url: '/maintenance-records', params: filters }),
      providesTags: ['MaintenanceRecord'],
    }),
    createMaintenanceRecord: builder.mutation({
      query: (body) => ({ url: '/maintenance-records', method: 'POST', body }),
      invalidatesTags: ['MaintenanceRecord'],
    }),
    exportMaintenanceRecords: builder.query({
      query: (params = {}) => ({
        url: '/maintenance-records/export',
        params,
        responseHandler: (response) => response.blob(),
      }),
    }),
    createPlantShutdown: builder.mutation({
      query: (body) => ({ url: '/plant-shutdowns', method: 'POST', body }),
      invalidatesTags: ['PlantShutdown'],
    }),
    updatePlantShutdown: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/plant-shutdowns/${id}`, method: 'PUT', body }),
      invalidatesTags: ['PlantShutdown'],
    }),
    approvePlantShutdown: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/plant-shutdowns/${id}/approve`, method: 'POST', body }),
      invalidatesTags: ['PlantShutdown'],
    }),
    rejectPlantShutdown: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/plant-shutdowns/${id}/reject`, method: 'POST', body }),
      invalidatesTags: ['PlantShutdown'],
    }),
    getAttendanceReportFilters: builder.query({
      query: () => '/attendance-report/filters',
      providesTags: ['Plant', 'Department', 'Shift', 'Role'],
    }),
    getAttendanceReport: builder.query({
      query: (filters = {}) => {
        const params = { page: filters.page ?? 1, per_page: filters.per_page ?? 15 };
        ['date_from', 'date_to', 'plant_id', 'department_id', 'shift_id', 'search'].forEach((key) => {
          if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') params[key] = filters[key];
        });
        return { url: '/attendance-report', params };
      },
      providesTags: ['Attendance', 'Employee'],
    }),
    getMonthlySalaryReport: builder.query({
      query: (params) => ({ url: '/salary-reports/monthly', params }),
      providesTags: ['SalaryReport'],
    }),
    getYearlySalaryReport: builder.query({
      query: (params) => ({ url: '/salary-reports/yearly', params }),
      providesTags: ['SalaryReport'],
    }),
    getStatutorySalaryReport: builder.query({
      query: (params) => ({ url: '/salary-reports/statutory', params }),
      providesTags: ['SalaryReport'],
    }),
    createPayroll: builder.mutation({
      query: (body) => ({ url: '/payrolls', method: 'POST', body }),
      invalidatesTags: ['SalaryReport'],
    }),
    generateEmployeePayroll: builder.mutation({
      query: ({ employeeId, ...body }) => ({
        url: `/payrolls/employees/${employeeId}/generate`,
        method: 'POST',
        body,
      }),
      invalidatesTags: ['SalaryReport'],
    }),
    lockPayrollEmployee: builder.mutation({
      query: ({ payrollId, employeeId }) => ({
        url: `/payrolls/${payrollId}/employees/${employeeId}/lock`,
        method: 'POST',
      }),
      invalidatesTags: (_result, _error, { payrollId, employeeId }) => [
        'SalaryReport',
        { type: 'PayrollPaymentDetails', id: `${payrollId}-${employeeId}` },
      ],
    }),
    getPayrollEmployeePaymentDetails: builder.query({
      query: ({ payrollId, employeeId }) => `/payrolls/${payrollId}/employees/${employeeId}/payment-details`,
      providesTags: (_result, _error, { payrollId, employeeId }) => [
        { type: 'PayrollPaymentDetails', id: `${payrollId}-${employeeId}` },
      ],
    }),
    getPayrollEmployeePaymentAccounts: builder.query({
      query: (employeeId) => `/payrolls/employees/${employeeId}/payment-accounts`,
      providesTags: (_result, _error, employeeId) => [
        { type: 'PayrollPaymentAccounts', id: employeeId },
      ],
    }),
    payPayrollEmployee: builder.mutation({
      query: ({ payrollId, employeeId, ...body }) => ({
        url: `/payrolls/${payrollId}/employees/${employeeId}/pay`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_result, _error, { payrollId, employeeId }) => [
        'SalaryReport',
        'MaintenanceRecord',
        { type: 'PayrollPaymentDetails', id: `${payrollId}-${employeeId}` },
      ],
    }),
    exportMonthlySalaryReport: builder.query({
      query: (params) => ({
        url: '/salary-reports/monthly/export',
        params,
        responseHandler: (response) => response.blob(),
      }),
    }),
    exportYearlySalaryReport: builder.query({
      query: (params) => ({
        url: '/salary-reports/yearly/export',
        params,
        responseHandler: (response) => response.blob(),
      }),
    }),
    getAttendanceRoster: builder.query({
      query: (filters = {}) => {
        const params = {
          page: filters.page ?? 1,
          per_page: filters.per_page ?? 15,
          date: filters.date,
        };
        ['plant_id', 'department_id', 'shift_id', 'search'].forEach((key) => {
          if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') params[key] = filters[key];
        });
        return { url: '/attendances/roster', params };
      },
      providesTags: ['Attendance', 'Employee'],
    }),
    checkInAttendance: builder.mutation({
      query: (body) => ({ url: '/attendances/check-in', method: 'POST', body }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    checkOutAttendance: builder.mutation({
      query: (body) => ({ url: '/attendances/check-out', method: 'POST', body }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    verifyAttendance: builder.mutation({
      query: (id) => ({ url: `/attendances/${id}/verify`, method: 'POST' }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    markShutdownPresent: builder.mutation({
      query: (body) => ({ url: '/attendances/shutdown-present', method: 'POST', body }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    approveAllAttendance: builder.mutation({
      query: (filters) => ({ url: '/attendances/approve-all', method: 'POST', body: filters }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    rejectAllAttendance: builder.mutation({
      query: (filters) => ({ url: '/attendances/reject-all', method: 'POST', body: filters }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    markAttendanceAbsent: builder.mutation({
      query: (body) => ({ url: '/attendances/mark-absent', method: 'POST', body }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    deleteAttendance: builder.mutation({
      query: (id) => ({ url: `/attendances/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Attendance', 'SalaryReport'],
    }),
    getEmployeeAdvances: builder.query({
      query: (filters = {}) => ({ url: '/employee-advances', params: filters }),
      providesTags: ['EmployeeAdvance'],
    }),
    createEmployeeAdvance: builder.mutation({
      query: (body) => ({ url: '/employee-advances', method: 'POST', body }),
      invalidatesTags: ['EmployeeAdvance', 'SalaryReport'],
    }),
    updateEmployeeAdvance: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/employee-advances/${id}`, method: 'PUT', body }),
      invalidatesTags: ['EmployeeAdvance', 'SalaryReport'],
    }),
    recoverEmployeeAdvance: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/employee-advances/${id}/recover`, method: 'POST', body }),
      invalidatesTags: ['EmployeeAdvance', 'SalaryReport'],
    }),
    cancelEmployeeAdvance: builder.mutation({
      query: (id) => ({ url: `/employee-advances/${id}/cancel`, method: 'POST' }),
      invalidatesTags: ['EmployeeAdvance', 'SalaryReport'],
    }),
    getEmployeeDocuments: builder.query({
      query: (employeeId) => `/employee-documents?employee_id=${employeeId}`,
      providesTags: (_result, _error, employeeId) => [{ type: 'EmployeeDocument', id: employeeId }],
    }),
    createEmployeeDocument: builder.mutation({
      query: (body) => ({ url: '/employee-documents', method: 'POST', body: toEmployeeDocumentRequestBody(body) }),
      invalidatesTags: (_result, _error, body) => [{ type: 'EmployeeDocument', id: body.employee_id }],
    }),
    deleteEmployeeDocument: builder.mutation({
      query: (id) => ({ url: `/employee-documents/${id}`, method: 'DELETE' }),
      invalidatesTags: ['EmployeeDocument'],
    }),
    getEmployeeBankAccounts: builder.query({
      query: (employeeId) => `/employee-bank-accounts?employee_id=${employeeId}`,
      providesTags: (_result, _error, employeeId) => [{ type: 'EmployeeBankAccount', id: employeeId }],
    }),
    createEmployeeBankAccount: builder.mutation({
      query: (body) => ({ url: '/employee-bank-accounts', method: 'POST', body }),
      invalidatesTags: (_result, _error, body) => [
        { type: 'EmployeeBankAccount', id: body.employee_id },
        { type: 'PayrollPaymentAccounts', id: body.employee_id },
      ],
    }),
    deleteEmployeeBankAccount: builder.mutation({
      query: (id) => ({ url: `/employee-bank-accounts/${id}`, method: 'DELETE' }),
      invalidatesTags: ['EmployeeBankAccount', 'PayrollPaymentAccounts'],
    }),

    // Shifts
    getShifts: builder.query({
      query: (arg) => buildSearchQuery('/shifts', arg),
      providesTags: ['Shift'],
    }),
    createShift: builder.mutation({
      query: (body) => ({ url: '/shifts', method: 'POST', body }),
      invalidatesTags: ['Shift', 'Employee', 'Plant', 'PlantShutdown'],
    }),
    updateShift: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/shifts/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Shift', 'Employee', 'Plant', 'PlantShutdown'],
    }),
    deleteShift: builder.mutation({
      query: (id) => ({ url: `/shifts/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Shift', 'Employee', 'Plant', 'PlantShutdown'],
    }),

    // Master data
    getPlants: builder.query({
      query: (arg) => buildSearchQuery('/plants', arg),
      providesTags: ['Plant'],
    }),
    createPlant: builder.mutation({
      query: (body) => ({ url: '/plants', method: 'POST', body }),
      invalidatesTags: ['Plant', 'Department', 'Holiday', 'Employee'],
    }),
    updatePlant: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/plants/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Plant', 'Department', 'Holiday', 'Employee'],
    }),
    deletePlant: builder.mutation({
      query: (id) => ({ url: `/plants/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Plant', 'Department', 'Holiday', 'Employee'],
    }),
    getDepartments: builder.query({
      query: (arg) => {
        if (typeof arg === 'number' || typeof arg === 'string') {
          return buildSearchQuery('/departments', { plant_id: arg, per_page: 15 });
        }
        return buildSearchQuery('/departments', arg);
      },
      providesTags: ['Department'],
    }),
    getDesignations: builder.query({
      query: (arg) => buildSearchQuery('/designations', arg),
      providesTags: ['Designation'],
    }),
    createDesignation: builder.mutation({
      query: (body) => ({ url: '/designations', method: 'POST', body }),
      invalidatesTags: ['Designation', 'Employee'],
    }),
    updateDesignation: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/designations/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Designation', 'Employee'],
    }),
    deleteDesignation: builder.mutation({
      query: (id) => ({ url: `/designations/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Designation', 'Employee'],
    }),
    createDepartment: builder.mutation({
      query: (body) => ({ url: '/departments', method: 'POST', body }),
      invalidatesTags: ['Department', 'Employee'],
    }),
    updateDepartment: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/departments/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Department', 'Employee'],
    }),
    deleteDepartment: builder.mutation({
      query: (id) => ({ url: `/departments/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Department', 'Employee'],
    }),
    getHolidays: builder.query({
      query: (arg) => buildSearchQuery(
        '/holidays',
        typeof arg === 'number' || typeof arg === 'string' ? { plant_id: arg } : arg,
      ),
      providesTags: ['Holiday'],
    }),
    createHoliday: builder.mutation({
      query: (body) => ({ url: '/holidays', method: 'POST', body }),
      invalidatesTags: ['Holiday', 'Attendance'],
    }),
    updateHoliday: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/holidays/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Holiday', 'Attendance'],
    }),
    deleteHoliday: builder.mutation({
      query: (id) => ({ url: `/holidays/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Holiday', 'Attendance'],
    }),

    // Charges
    getCharges: builder.query({
      query: (arg) => buildSearchQuery('/charges', arg),
      providesTags: ['Charge'],
    }),
    createCharge: builder.mutation({
      query: (body) => ({ url: '/charges', method: 'POST', body }),
      invalidatesTags: ['Charge', 'Employee', 'SalaryReport'],
    }),
    updateCharge: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/charges/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Charge', 'Employee', 'SalaryReport'],
    }),
    deleteCharge: builder.mutation({
      query: (id) => ({ url: `/charges/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Charge', 'Employee', 'SalaryReport'],
    }),

    // Roles
    getRoles: builder.query({
      query: (arg) => buildSearchQuery('/roles', arg),
      providesTags: ['Role'],
    }),
    createRole: builder.mutation({
      query: (body) => ({ url: '/roles', method: 'POST', body }),
      invalidatesTags: ['Role', 'User', 'Users', 'Dashboard'],
    }),
    updateRole: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/roles/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Role', 'User', 'Users', 'Dashboard'],
    }),
    deleteRole: builder.mutation({
      query: (id) => ({ url: `/roles/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Role', 'User', 'Users', 'Dashboard'],
    }),

    // Permissions
    getPermissions: builder.query({
      query: () => '/permissions',
      providesTags: ['Permission'],
    }),
    seedPermissions: builder.mutation({
      query: (body) => ({ url: '/permissions/seed', method: 'POST', body }),
      invalidatesTags: ['Permission', 'Role', 'User', 'Users', 'Dashboard'],
    }),
    createPermission: builder.mutation({
      query: (body) => ({ url: '/permissions', method: 'POST', body }),
      invalidatesTags: ['Permission', 'Role', 'User', 'Users', 'Dashboard'],
    }),
    updatePermission: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/permissions/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Permission', 'Role', 'User', 'Users', 'Dashboard'],
    }),
    deletePermission: builder.mutation({
      query: (id) => ({ url: `/permissions/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Permission', 'Role', 'User', 'Users', 'Dashboard'],
    }),
  }),
});

export const {
  useLoginMutation,
  useLogoutMutation,
  useGetUserQuery,
  useGetDashboardQuery,
  useGetUsersQuery,
  useLazyGetUsersQuery,
  useGetUserByIdQuery,
  useCreateUserMutation,
  useUpdateUserMutation,
  useDeleteUserMutation,
  useGetEmployeesQuery,
  useLazyGetEmployeesQuery,
  useGetEmployeeByIdQuery,
  useGetEmployeeAttendanceQuery,
  useLazyGetEmployeeAttendanceQuery,
  useCreateEmployeeMutation,
  useUpdateEmployeeMutation,
  useApproveEmployeeMutation,
  useRejectEmployeeMutation,
  useDeleteEmployeeMutation,
  useGetEmployeeSalaryHistoryQuery,
  useCreateEmployeeSalaryMutation,
  useUpdateEmployeeSalaryMutation,
  useGetAttendanceFiltersQuery,
  useGetPlantShutdownsQuery,
  useGetMaintenanceRecordsQuery,
  useCreateMaintenanceRecordMutation,
  useLazyExportMaintenanceRecordsQuery,
  useCreatePlantShutdownMutation,
  useUpdatePlantShutdownMutation,
  useApprovePlantShutdownMutation,
  useRejectPlantShutdownMutation,
  useGetAttendanceReportFiltersQuery,
  useGetAttendanceReportQuery,
  useGetMonthlySalaryReportQuery,
  useGetYearlySalaryReportQuery,
  useGetStatutorySalaryReportQuery,
  useCreatePayrollMutation,
  useGenerateEmployeePayrollMutation,
  useLockPayrollEmployeeMutation,
  useLazyGetPayrollEmployeePaymentDetailsQuery,
  useLazyGetPayrollEmployeePaymentAccountsQuery,
  usePayPayrollEmployeeMutation,
  useLazyExportMonthlySalaryReportQuery,
  useLazyExportYearlySalaryReportQuery,
  useGetAttendanceRosterQuery,
  useCheckInAttendanceMutation,
  useCheckOutAttendanceMutation,
  useVerifyAttendanceMutation,
  useMarkShutdownPresentMutation,
  useApproveAllAttendanceMutation,
  useRejectAllAttendanceMutation,
  useMarkAttendanceAbsentMutation,
  useDeleteAttendanceMutation,
  useGetEmployeeAdvancesQuery,
  useCreateEmployeeAdvanceMutation,
  useUpdateEmployeeAdvanceMutation,
  useRecoverEmployeeAdvanceMutation,
  useCancelEmployeeAdvanceMutation,
  useGetEmployeeDocumentsQuery,
  useCreateEmployeeDocumentMutation,
  useDeleteEmployeeDocumentMutation,
  useGetEmployeeBankAccountsQuery,
  useCreateEmployeeBankAccountMutation,
  useDeleteEmployeeBankAccountMutation,
  useGetShiftsQuery,
  useCreateShiftMutation,
  useUpdateShiftMutation,
  useDeleteShiftMutation,
  useGetPlantsQuery,
  useLazyGetPlantsQuery,
  useCreatePlantMutation,
  useUpdatePlantMutation,
  useDeletePlantMutation,
  useGetDepartmentsQuery,
  useGetDesignationsQuery,
  useCreateDesignationMutation,
  useUpdateDesignationMutation,
  useDeleteDesignationMutation,
  useCreateDepartmentMutation,
  useUpdateDepartmentMutation,
  useDeleteDepartmentMutation,
  useGetHolidaysQuery,
  useCreateHolidayMutation,
  useUpdateHolidayMutation,
  useDeleteHolidayMutation,
  useGetChargesQuery,
  useCreateChargeMutation,
  useUpdateChargeMutation,
  useDeleteChargeMutation,
  useGetRolesQuery,
  useLazyGetRolesQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
  useGetPermissionsQuery,
  useSeedPermissionsMutation,
  useCreatePermissionMutation,
  useUpdatePermissionMutation,
  useDeletePermissionMutation,
} = api;
