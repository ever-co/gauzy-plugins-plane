import {
	BaseEntityEnum,
	FavoriteEntityTypeEnum
} from '@ever-gauzy/plugin-integration-plane-models';
import { CyclesService } from '../cycles/cycles.service';
import { ProjectModuleService } from '../project-module/project-module.service';
import { IssueViewService } from '../views/view.service';
import { UserFavoritesService } from './user-favorites.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	currentTenantId: () => 'tenant',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

/** Gauzy stand-in: every entity comes back as the stored row, with its project in the `projectId` column. */
function setup(entity: BaseEntityEnum, row: Record<string, any>) {
	const withGauzy = (prototype: object, path: string, data: any): any => {
		const service = Object.create(prototype);
		service.path = path;
		service.apiFetch = async () => ({ data });
		Object.defineProperty(service, 'logger', {
			value: { error: () => undefined }
		});
		return service;
	};
	const service = withGauzy(UserFavoritesService.prototype, '/favorite', {
		items: [{ id: 'favorite', entity, entityId: row.id }],
		total: 1
	});
	service._cycleService = withGauzy(
		CyclesService.prototype,
		'/organization-sprint',
		row
	);
	service._issueViewService = withGauzy(
		IssueViewService.prototype,
		'/task-views',
		row
	);
	service._projectModuleService = withGauzy(
		ProjectModuleService.prototype,
		'/organization-project-modules',
		row
	);
	service._projectService = { getProject: async () => row };
	return service as UserFavoritesService;
}

describe('UserFavoritesService.findEmployeeFavorites', () => {
	it.each([
		[FavoriteEntityTypeEnum.CYCLE, BaseEntityEnum.OrganizationSprint],
		[FavoriteEntityTypeEnum.VIEW, BaseEntityEnum.TaskView],
		[
			FavoriteEntityTypeEnum.MODULE,
			BaseEntityEnum.OrganizationProjectModule
		]
	])('returns the project of a favorite %s', async (type, entity) => {
		const service = setup(entity, {
			id: 'entity',
			name: 'Entity',
			projectId: PROJECT_ID
		});

		const [favorite] = await service.findEmployeeFavorites();

		expect(favorite).toMatchObject({
			entity_type: type,
			entity_identifier: 'entity',
			entity_data: { name: 'Entity', project_id: PROJECT_ID },
			project_id: PROJECT_ID
		});
	});

	it('uses the id of a favorite project as its project', async () => {
		const service = setup(BaseEntityEnum.OrganizationProject, {
			id: PROJECT_ID,
			name: 'Project'
		});

		const [favorite] = await service.findEmployeeFavorites();

		expect(favorite.project_id).toBe(PROJECT_ID);
	});

	it('keeps a workspace view without a project', async () => {
		const service = setup(BaseEntityEnum.TaskView, {
			id: 'entity',
			name: 'Workspace view',
			projectId: null
		});

		const [favorite] = await service.findEmployeeFavorites();

		expect(favorite.project_id).toBeNull();
		expect(favorite.entity_data.project_id).toBeNull();
	});
});
