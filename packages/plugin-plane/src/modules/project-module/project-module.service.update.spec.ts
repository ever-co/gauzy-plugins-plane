import { ValidationPipe } from '@nestjs/common';
import { ProjectModuleStatusEnum } from '@ever-gauzy/plugin-integration-plane-models';
import { ProjectModuleService } from './project-module.service';
import { UpdateModuleDTO } from './dto/update-module.dto';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	currentTenantId: () => 'tenant',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const MODULE_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const EMPLOYEE_ID = '33333333-3333-4333-8333-333333333333';
const MEMBER_ID = '44444444-4444-4444-8444-444444444444';
const TASK_ID = '55555555-5555-4555-8555-555555555555';
const NEW_MEMBER_ID = '66666666-6666-4666-8666-666666666666';
const NEW_LEAD_ID = '77777777-7777-4777-8777-777777777777';
const UNKNOWN_LEAD_ID = '88888888-8888-4888-8888-888888888888';

function setup(
	existingMembers: Array<{ employeeId: string; isManager: boolean }> = [
		{ employeeId: MEMBER_ID, isManager: false },
		{ employeeId: EMPLOYEE_ID, isManager: true }
	]
) {
	const stored: Record<string, any> = {
		id: MODULE_ID,
		name: 'Module 1',
		description: 'Original description',
		status: ProjectModuleStatusEnum.IN_PROGRESS,
		startDate: '2026-12-01T00:00:00.000Z',
		endDate: '2026-12-14T00:00:00.000Z',
		projectId: PROJECT_ID,
		tenantId: 'tenant',
		organizationId: 'organization',
		members: existingMembers
	};
	const puts: Record<string, any>[] = [];
	const service: any = Object.create(ProjectModuleService.prototype);
	service.path = '/organization-project-modules';
	Object.defineProperty(service, 'logger', {
		value: { error: () => undefined }
	});
	service._projectService = {
		getExternalProject: async () => ({
			id: PROJECT_ID,
			members: [
				{ employeeId: EMPLOYEE_ID, employee: { id: EMPLOYEE_ID } },
				{ employeeId: NEW_LEAD_ID, employee: { id: NEW_LEAD_ID } }
			]
		})
	};
	service._userFavoriteService = {
		findEmployeeFavoriteEntityIds: async () => []
	};
	service.apiFetch = async ({ method, body }: any) => {
		if (method === 'GET') return { data: { ...stored } };
		const sent = JSON.parse(JSON.stringify(body));
		puts.push(sent);
		Object.assign(stored, sent);
		return { data: { ...stored } };
	};
	return { service: service as ProjectModuleService, puts, stored };
}

const parse = (body: object) =>
	new ValidationPipe({ transform: false }).transform(body, {
		type: 'body',
		metatype: UpdateModuleDTO
	});

describe('ProjectModuleService.update', () => {
	it('renames a module without overwriting other fields or clearing members, lead, or tasks', async () => {
		const { service, puts } = setup();
		const updated: any = await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ name: 'Renamed Module' })
		);

		expect(puts[0]).toMatchObject({
			id: MODULE_ID,
			name: 'Renamed Module',
			description: 'Original description',
			status: ProjectModuleStatusEnum.IN_PROGRESS,
			startDate: '2026-12-01T00:00:00.000Z',
			endDate: '2026-12-14T00:00:00.000Z',
			projectId: PROJECT_ID
		});
		expect(puts[0]).not.toHaveProperty('memberIds');
		expect(puts[0]).not.toHaveProperty('managerIds');
		expect(puts[0]).not.toHaveProperty('tasks');
		expect(updated).toMatchObject({
			name: 'Renamed Module',
			description: 'Original description',
			status: ProjectModuleStatusEnum.IN_PROGRESS
		});
	});

	it('adds issues without overwriting existing module fields or clearing members/lead', async () => {
		const { service, puts } = setup();
		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ issues: [TASK_ID] })
		);

		expect(puts[0]).toMatchObject({
			name: 'Module 1',
			description: 'Original description',
			status: ProjectModuleStatusEnum.IN_PROGRESS,
			tasks: [{ id: TASK_ID }]
		});
		expect(puts[0]).not.toHaveProperty('memberIds');
		expect(puts[0]).not.toHaveProperty('managerIds');
	});

	it('updates lead_id while preserving existing members and clears managerIds when explicitly null', async () => {
		const { service, puts } = setup();
		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ lead_id: NEW_LEAD_ID })
		);
		expect(puts[0]).toMatchObject({
			name: 'Module 1',
			memberIds: [MEMBER_ID],
			managerIds: [NEW_LEAD_ID]
		});
		expect(puts[0]).not.toHaveProperty('tasks');

		await service.update(MODULE_ID, PROJECT_ID, { lead_id: null as any });
		expect(puts[1]).toMatchObject({
			memberIds: [MEMBER_ID],
			managerIds: []
		});
	});

	it('updates member_ids while preserving existing lead and clears memberIds/tasks when explicitly null', async () => {
		const { service, puts } = setup();
		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ member_ids: [NEW_MEMBER_ID] })
		);
		expect(puts[0]).toMatchObject({
			name: 'Module 1',
			memberIds: [NEW_MEMBER_ID],
			managerIds: [EMPLOYEE_ID]
		});
		expect(puts[0]).not.toHaveProperty('tasks');

		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ member_ids: null, issues: null })
		);
		expect(puts[1]).toMatchObject({
			name: 'Module 1',
			memberIds: [],
			managerIds: [EMPLOYEE_ID],
			tasks: []
		});
	});

	it('does not clear managerIds when a non-null lead_id is not found in project members', async () => {
		const { service, puts } = setup();
		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({ lead_id: UNKNOWN_LEAD_ID })
		);
		expect(puts[0]).not.toHaveProperty('memberIds');
		expect(puts[0]).not.toHaveProperty('managerIds');

		await service.update(
			MODULE_ID,
			PROJECT_ID,
			await parse({
				lead_id: UNKNOWN_LEAD_ID,
				member_ids: [NEW_MEMBER_ID]
			})
		);
		expect(puts[1]).toMatchObject({
			memberIds: [NEW_MEMBER_ID],
			managerIds: [EMPLOYEE_ID]
		});
	});

	it('handles an empty update payload without overwriting existing fields', async () => {
		const { service, puts } = setup();
		await service.update(MODULE_ID, PROJECT_ID, await parse({}));

		expect(puts[0]).toMatchObject({
			name: 'Module 1',
			description: 'Original description',
			status: ProjectModuleStatusEnum.IN_PROGRESS,
			projectId: PROJECT_ID
		});
		expect(puts[0]).not.toHaveProperty('memberIds');
		expect(puts[0]).not.toHaveProperty('managerIds');
		expect(puts[0]).not.toHaveProperty('tasks');
	});

	it('keeps sending every field of a full update', async () => {
		const { service, puts } = setup();
		await service.update(MODULE_ID, PROJECT_ID, {
			name: 'Full Module',
			description: 'Updated description',
			status: ProjectModuleStatusEnum.COMPLETED,
			start_date: '2026-12-05' as any,
			target_date: '2026-12-20' as any,
			member_ids: [MEMBER_ID],
			lead_id: EMPLOYEE_ID,
			project_id: PROJECT_ID,
			issues: [TASK_ID]
		});

		expect(puts[0]).toMatchObject({
			name: 'Full Module',
			description: 'Updated description',
			status: ProjectModuleStatusEnum.COMPLETED,
			startDate: '2026-12-05',
			endDate: '2026-12-20',
			memberIds: [MEMBER_ID],
			managerIds: [EMPLOYEE_ID],
			projectId: PROJECT_ID,
			tasks: [{ id: TASK_ID }]
		});
	});
});
