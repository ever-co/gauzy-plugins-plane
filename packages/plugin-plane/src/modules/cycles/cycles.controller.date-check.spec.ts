import { INestApplication, ValidationPipe } from '@nestjs/common';
import { RouterModule } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { CyclesController } from './cycles.controller';
import { CyclesService } from './cycles.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const PROJECT = '11111111-1111-4111-8111-111111111111';
const OTHER_PROJECT = '22222222-2222-4222-8222-222222222222';
const CYCLE = '33333333-3333-4333-8333-333333333333';

const sprints = [
	{
		id: CYCLE,
		projectId: PROJECT,
		startDate: '2027-01-04T00:00:00.000Z',
		endDate: '2027-01-15T00:00:00.000Z'
	},
	{
		id: '44444444-4444-4444-8444-444444444444',
		projectId: PROJECT,
		startDate: '2027-02-01T00:00:00.000Z',
		endDate: '2027-02-12T00:00:00.000Z'
	},
	{
		id: '55555555-5555-4555-8555-555555555555',
		projectId: OTHER_PROJECT,
		startDate: '2027-03-01T00:00:00.000Z',
		endDate: '2027-03-12T00:00:00.000Z'
	}
].map((sprint) => ({ ...sprint, name: 'Sprint', status: 'active' }));

/** Gauzy stand-in: lists the sprints, narrowed by project only when the query asks for it. */
const cyclesService: any = Object.create(CyclesService.prototype);
cyclesService._userFavoriteService = {
	findEmployeeFavoriteEntityIds: async () => []
};
cyclesService.apiFetch = async ({ query }: { query: string }) => {
	const projectId = new URLSearchParams(query).get('where[projectId]');
	return {
		data: {
			items: sprints.filter(
				(sprint) => !projectId || sprint.projectId === projectId
			)
		}
	};
};

describe('POST /projects/:projectId/cycles/date-check', () => {
	let app: INestApplication;

	beforeAll(async () => {
		class CyclesTestModule {}
		const moduleRef = await Test.createTestingModule({
			imports: [
				{
					module: CyclesTestModule,
					controllers: [CyclesController],
					providers: [
						{ provide: CyclesService, useValue: cyclesService }
					]
				},
				RouterModule.register([
					{
						path: 'projects/:projectId/cycles',
						module: CyclesTestModule
					}
				])
			]
		}).compile();
		app = moduleRef.createNestApplication();
		app.useGlobalPipes(new ValidationPipe());
		await app.init();
	});

	afterAll(() => app.close());

	const dateCheck = async (body: object) => {
		const response = await request(app.getHttpServer())
			.post(`/projects/${PROJECT}/cycles/date-check`)
			.send(body)
			.expect(200);
		return response.body.status;
	};

	it('ignores cycles of other projects', async () => {
		expect(
			await dateCheck({
				start_date: '2027-03-01',
				end_date: '2027-03-12'
			})
		).toBe(true);
	});

	it('ignores the cycle being edited', async () => {
		expect(
			await dateCheck({
				start_date: '2027-01-04',
				end_date: '2027-01-18',
				cycle_id: CYCLE
			})
		).toBe(true);
	});

	it('rejects a new cycle that overlaps one of the same project', async () => {
		expect(
			await dateCheck({
				start_date: '2027-01-10',
				end_date: '2027-01-20'
			})
		).toBe(false);
	});

	it('rejects an edited cycle that overlaps another one of the same project', async () => {
		expect(
			await dateCheck({
				start_date: '2027-01-04',
				end_date: '2027-02-05',
				cycle_id: CYCLE
			})
		).toBe(false);
	});
});
