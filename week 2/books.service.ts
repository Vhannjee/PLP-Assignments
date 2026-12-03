import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { CreateBookDto } from "./dto/create-book.dto";
import { UpdateBookDto } from "./dto/update-book.dto";

@Injectable()
export class BooksService {
  constructor(private prisma: PrismaService) {}

  async findAll(genreId?: string, search?: string, page?: string, limit?: string) {
    // 1) build the where clause from the filters
    const where: Prisma.BookWhereInput = {};
    if (genreId) {
      const id = Number(genreId);
      if (!Number.isInteger(id)) throw new BadRequestException("genreId must be an integer");
      where.genreId = id;
    }
    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { author: { contains: search, mode: "insensitive" } },
      ];
    }

    // 2) pagination: defaults page=1, limit=10, limit capped at 100
    const pageNum = Math.max(1, Math.floor(Number(page)) || 1);
    const take = Math.min(100, Math.max(1, Math.floor(Number(limit)) || 10));
    const skip = (pageNum - 1) * take;

    // 3) run the page query and the total count together
    const [data, total] = await this.prisma.$transaction([
      this.prisma.book.findMany({
        where,
        skip,
        take,
        orderBy: { title: "asc" },
        include: { genre: true },
      }),
      this.prisma.book.count({ where }),
    ]);

    return {
      data,
      meta: { total, page: pageNum, limit: take, totalPages: Math.ceil(total / take) },
    };
  }

  async findOne(id: number) {
    const book = await this.prisma.book.findUnique({ where: { id }, include: { genre: true } });
    if (!book) throw new NotFoundException(`Book ${id} not found`);
    return book;
  }

  async create(dto: CreateBookDto) {
    await this.assertGenreExists(dto.genreId);
    const dup = await this.prisma.book.findUnique({ where: { isbn: dto.isbn } });
    if (dup) throw new ConflictException(`ISBN ${dto.isbn} already exists`);

    return this.prisma.book.create({
      data: { ...dto, availableCopies: dto.totalCopies },
      include: { genre: true },
    });
  }

  async update(id: number, dto: UpdateBookDto) {
    const book = await this.findOne(id);
    if (dto.genreId !== undefined) await this.assertGenreExists(dto.genreId);
    if (dto.isbn && dto.isbn !== book.isbn) {
      const dup = await this.prisma.book.findUnique({ where: { isbn: dto.isbn } });
      if (dup) throw new ConflictException(`ISBN ${dto.isbn} already exists`);
    }

    const data: Prisma.BookUncheckedUpdateInput = { ...dto };
    if (dto.totalCopies !== undefined) {
      // keep borrowed copies borrowed: shift availability by the change in total
      const diff = dto.totalCopies - book.totalCopies;
      data.availableCopies = Math.max(0, book.availableCopies + diff);
    }
    return this.prisma.book.update({ where: { id }, data, include: { genre: true } });
  }

  async remove(id: number) {
    await this.findOne(id);
    return this.prisma.book.delete({ where: { id } });
  }

  private async assertGenreExists(genreId: number) {
    const genre = await this.prisma.genre.findUnique({ where: { id: genreId } });
    if (!genre) throw new BadRequestException(`Genre ${genreId} does not exist`);
  }
}
