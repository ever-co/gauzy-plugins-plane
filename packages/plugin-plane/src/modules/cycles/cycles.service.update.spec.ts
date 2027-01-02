import { ValidationPipe } from '@nestjs/common';
import { CycleStatusEnum } from '@ever-gauzy/plugin-integration-plane-models';
import { CyclesService } from './cycles.service';
import { UpdateCycleDTO } from './dto/update-cycle.dto';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const ID = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE = '22222222-2222-4222-8222-222222222222';

/** Gauzy stand-in: PUT answers with the submitted columns only (TypeORM `save`), GET with the stored row. */
function setup() {
	const stored: Record<string, any> = {
		id: ID,
		name: 'Sprint 1',
		goal: 'Goal',
		status: 'active',
		startDate: '2026-12-01T00:00:00.000Z',
		endDate: '2026-12-14T00:00:00.000Z',
		length: 14,
		members: [{ employeeId: EMPLOYEE, roleId: 'manager' }]
	};
	const puts: Record<string, any>[] = [];
	const service: any = Object.create(CyclesService.prototype);
	service.path = '/organization-sprint';
	Object.defineProperty(service, 'logger', {
		value: { error: () => undefined }
	});
	service._userFavoriteService = {
		findEmployeeFavoriteEntityIds: async () => []
	};
	service.apiFetch = async ({ method, body }: any) => {
		if (method === 'GET') return { data: stored };
		const sent = JSON.parse(JSON.stringify(body));
		puts.push(sent);
		const { memberIds, managerIds, ...columns } = sent;
		Object.assign(stored, columns);
		return { data: { id: ID, ...columns } };
	};
	return { service: service as CyclesService, puts, stored };
}

const parse = (body: object) =>
	new ValidationPipe({ transform: false }).transform(body, {
		type: 'body',
		metatype: UpdateCycleDTO
	});

describe('CyclesService.update', () => {
	it('saves new dates when Plane sends only the dates', async () => {
		const { service, puts } = setup();
		const input = await parse({
			start_date: '2020-01-01',
			end_date: '2020-01-10'
		});
		const cycle: any = await service.update(ID, input);
		expect(puts[0]).toEqual({
			startDate: '2020-01-01',
			endDate: '2020-01-10',
			length: 10,
			status: 'completed'
		});
		expect(cycle).toMatchObject({
			name: 'Sprint 1',
			start_date: '2020-01-01',
			status: CycleStatusEnum.COMPLETED
		});
	});

	it('renames a cycle without touching its dates, status or members', async () => {
		const { service, puts } = setup();
		const cycle: any = await service.update(
			ID,
			await parse({ name: 'Renamed' })
		);
		expect(puts[0]).toEqual({ name: 'Renamed' });
		expect(cycle).toMatchObject({
			name: 'Renamed',
			status: CycleStatusEnum.CURRENT,
			assignee_ids: [EMPLOYEE]
		});
	});

	it('does not send an empty manager when only the status is given', async () => {
		const { service, puts } = setup();
		await service.update(
			ID,
			await parse({ status: CycleStatusEnum.COMPLETED })
		);
		expect(puts[0]).toEqual({ status: 'completed' });
	});

	it('handles an empty update payload without throwing', async () => {
		const { service, puts } = setup();
		const cycle: any = await service.update(ID, await parse({}));
		expect(puts[0]).toEqual({});
		expect(cycle).toMatchObject({
			name: 'Sprint 1',
			status: CycleStatusEnum.CURRENT
		});
	});

	it('keeps sending every field of a full update', async () => {
		const { service, puts } = setup();
		await service.update(ID, {
			name: 'Full',
			description: 'd',
			project_id: ID,
			status: CycleStatusEnum.DRAFT,
			start_date: '2026-12-01' as any,
			end_date: '2026-12-03' as any,
			owned_by_id: EMPLOYEE,
			assignee_ids: [EMPLOYEE]
		});
		expect(puts[0]).toEqual({
			name: 'Full',
			goal: 'd',
			projectId: ID,
			status: 'draft',
			startDate: '2026-12-01',
			endDate: '2026-12-03',
			length: 3,
			managerIds: [EMPLOYEE],
			memberIds: [EMPLOYEE]
		});
	});
});
