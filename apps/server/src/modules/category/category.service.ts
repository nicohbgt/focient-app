import { prisma, type PrismaClient } from '@focient/database';

export const STANDARD_CATEGORIES = [
  { name: 'Pekerjaan Inti', colorToken: 'blue', scheduleWindow: 'active_hours' as const, isDefault: true },
  { name: 'Fokus Inti', colorToken: 'purple', scheduleWindow: 'active_hours' as const, isDefault: true },
  { name: 'Pengembangan', colorToken: 'teal', scheduleWindow: 'active_hours' as const, isDefault: true },
  { name: 'Refleksi', colorToken: 'green', scheduleWindow: 'active_hours' as const, isDefault: true },
  { name: 'Manajemen Pribadi', colorToken: 'amber', scheduleWindow: 'outside_active_hours' as const, isDefault: true },
] as const;

export interface CategoryDto {
  id: string;
  userId: string;
  name: string;
  colorToken: string;
  scheduleWindow: 'active_hours' | 'outside_active_hours';
  isDefault: boolean;
  createdAt: string;
}

export class CategoryService {
  constructor(private readonly db: Pick<PrismaClient, 'category'> = prisma) {}

  async listOrSeedCategories(userId: string): Promise<CategoryDto[]> {
    let categories = await this.db.category.findMany({
      where: { userId },
      orderBy: { createdAt: 'asc' },
    });

    if (categories.length === 0) {
      await this.db.category.createMany({
        data: STANDARD_CATEGORIES.map((std) => ({
          userId,
          name: std.name,
          colorToken: std.colorToken,
          scheduleWindow: std.scheduleWindow,
          isDefault: std.isDefault,
        })),
      });

      categories = await this.db.category.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
    }

    return categories.map((c) => ({
      id: c.id,
      userId: c.userId,
      name: c.name,
      colorToken: c.colorToken,
      scheduleWindow: c.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
      isDefault: c.isDefault,
      createdAt: c.createdAt.toISOString(),
    }));
  }

  async createCategory(
    userId: string,
    input: { name: string; colorToken?: string; scheduleWindow?: 'active_hours' | 'outside_active_hours'; isDefault?: boolean }
  ): Promise<CategoryDto> {
    const category = await this.db.category.create({
      data: {
        userId,
        name: input.name,
        colorToken: input.colorToken ?? 'blue',
        scheduleWindow: input.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
        isDefault: input.isDefault ?? false,
      },
    });

    return {
      id: category.id,
      userId: category.userId,
      name: category.name,
      colorToken: category.colorToken,
      scheduleWindow: category.scheduleWindow === 'outside_active_hours' ? 'outside_active_hours' : 'active_hours',
      isDefault: category.isDefault,
      createdAt: category.createdAt.toISOString(),
    };
  }

  async deleteCategory(userId: string, categoryId: string): Promise<void> {
    await this.db.category.deleteMany({
      where: { id: categoryId, userId },
    });
  }
}

export const categoryService = new CategoryService();
