import { ProjectController } from './project.controller';
import { ProjectService } from './project.service';

jest.mock('uuid', () => ({ v4: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../config/credentials', () => ({
	...jest.requireActual('../../config/credentials'),
	currentEmployeeId: () => 'employee',
	currentTenantId: () => 'tenant',
	getCurrentOrganizationSlug: () => 'organization',
	getCurrentTenantId: () => 'tenant'
}));

const PROJECT_ID = '22222222-2222-4222-8222-222222222222';

/** Gauzy stand-in: a PUT only changes the fields that are in the JSON it receives. */
function setup(archive: Record<string, any>) {
	const stored: Record<string, any> = {
		id: PROJECT_ID,
		name: 'Project 1',
		members: [],
		...archive
	};
	const projects: any = Object.create(ProjectService.prototype);
	projects.path = '/organization-projects';
	Object.defineProperty(projects, 'logger', {
		value: { error: () => undefined, warn: () => undefined }
	});
	projects.apiFetch = async ({ method, body }: any) => {
		if (method === 'PUT') {
			Object.assign(stored, JSON.parse(JSON.stringify(body)));
		}
		return { data: { ...stored } };
	};
	const controller: any = Object.create(ProjectController.prototype);
	controller._projectService = projects;

	return { controller: controller as ProjectController, stored };
}

describe('ProjectController archive', () => {
	it('clears the archive date when the project is un-archived', async () => {
		const { controller, stored } = setup({
			isArchived: true,
			archivedAt: '2026-12-01T00:00:00.000Z'
		});

		const project = await controller.unarchive(PROJECT_ID);

		expect(stored.isArchived).toBe(false);
		expect(stored.archivedAt).toBeNull();
		expect(project.archived_at).toBeNull();
	});

	it('sets the archive date when the project is archived', async () => {
		const { controller, stored } = setup({
			isArchived: false,
			archivedAt: null
		});

		await controller.archive(PROJECT_ID);

		expect(stored.isArchived).toBe(true);
		expect(stored.archivedAt).toEqual(expect.any(String));
	});
});
