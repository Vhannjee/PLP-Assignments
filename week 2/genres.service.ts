import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateGenreDto } from "./dto/create-genre.dto";
import { UpdateGenreDto } from "./dto/update-genre.dto";

@Injectable()
export class GenresService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.genre.findMany({ orderBy: { name: "asc" } });
  }

  async findOne(id: number) {
    const genre = await this.prisma.genre.findUnique({
      where: { id },
      include: { books: true },
    });
    if (!genre) throw new NotFoundException(`Genre ${id} not found`);
    return genre;
  }

  async create(dto: CreateGenreDto) {
    await this.assertUnique(dto.name, dto.slug);
    return this.prisma.genre.create({ data: dto });
  }

  async update(id: number, dto: UpdateGenreDto) {
    await this.findOne(id); // 404 if missing
    await this.assertUnique(dto.name, dto.slug, id);
    return this.prisma.genre.update({ where: { id }, data: dto });
  }

  async remove(id: number) {
    await this.findOne(id);
    const bookCount = await this.prisma.book.count({ where: { genreId: id } });
    if (bookCount > 0) {
      throw new ConflictException(`Genre ${id} still has ${bookCount} book(s)`);
    }
    return this.prisma.genre.delete({ where: { id } });
  }

  private async assertUnique(name?: string, slug?: string, ignoreId?: number) {
    const or = [
      ...(name ? [{ name }] : []),
      ...(slug ? [{ slug }] : []),
    ];
    if (or.length === 0) return;
    const clash = await this.prisma.genre.findFirst({
      where: { OR: or, ...(ignoreId && { NOT: { id: ignoreId } }) },
    });
    if (clash) throw new ConflictException("A genre with that name or slug already exists");
  }
}
