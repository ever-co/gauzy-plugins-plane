import { currentTenantId, getCurrentOrganizationSlug } from '../../config/credentials';
import { PagesService } from './pages.service';

jest.mock('uuid', () => ({ v4: jest.fn() }));
jest.mock('../../config/credentials', () => ({
	currentTenantId: jest.fn(),
	getCurrentOrganizationSlug: jest.fn()
}));

describe('PagesService default category', () => {
	it.each(['existing', 'created'])('reuses the %s category only within its tenant and organization', async (source) => {
		const service = Object.create(PagesService.prototype);
		Object.defineProperty(service, 'logger', { value: { log: jest.fn(), error: jest.fn() } });
		const lookups: string[] = [];
		service.apiFetch = async ({ method, query, body }) => {
			const id = currentTenantId() + '/' + getCurrentOrganizationSlug();
			if (method === 'POST') {
				expect(body.organizationId).toBe(getCurrentOrganizationSlug());
				return { data: { id } };
			}
			lookups.push(JSON.parse(new URLSearchParams(query).get('data')).findInput.organizationId);
			return { data: { items: source === 'existing' ? [{ name: 'Pages', id }] : [] } };
		};

		async function category(tenant: string, org: string) {
			jest.mocked(currentTenantId).mockReturnValue(tenant);
			jest.mocked(getCurrentOrganizationSlug).mockReturnValue(org);
			return service.getOrCreateDefaultCategory();
		}

		expect(await category(source, 'a')).toBe(source + '/a');
		expect(await category(source, 'b')).toBe(source + '/b');
		expect(await category(source + '-other', 'a')).toBe(source + '-other/a');
		expect(await category(source, 'a')).toBe(source + '/a');
		expect(lookups).toEqual(['a', 'b', 'a']);
		await category(source, '');
		await category(source, '');
		expect(lookups).toHaveLength(5);
	});
});
