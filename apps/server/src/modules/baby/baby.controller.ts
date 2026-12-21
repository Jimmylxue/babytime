import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
} from '@nestjs/common';
import { BabyService } from './baby.service';
import { CreateBabyDto, UpdateBabyDto } from './dto/create-baby.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CareGuideDto } from './dto/care-guide.dto';
import { CreateCareItemDto, UpdateCareItemDto } from './dto/care-item.dto';

@Controller('baby')
@UseGuards(JwtAuthGuard)
export class BabyController {
  constructor(private readonly babyService: BabyService) {}

  @Post()
  @HttpCode(200)
  async create(@Request() req, @Body() createBabyDto: CreateBabyDto) {
    const baby = await this.babyService.create(req.user.id, createBabyDto);
    return baby;
  }

  @Get()
  async findAll(@Request() req) {
    const babies = await this.babyService.findAllByUser(req.user.id);
    return babies;
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Request() req) {
    const baby = await this.babyService.findOne(id, req.user.id);
    return baby;
  }

  @Get(':id/care-guide')
  async getCareGuide(@Param('id') id: string, @Request() req) {
    return this.babyService.getCareGuide(id, req.user.id);
  }

  @Put(':id/care-guide')
  async updateCareGuide(@Param('id') id: string, @Request() req, @Body() dto: CareGuideDto) {
    return this.babyService.updateCareGuide(id, req.user.id, dto);
  }

  @Get(':id/care-items')
  async getCareItems(@Param('id') id: string, @Request() req) {
    return this.babyService.getCareItems(id, req.user.id);
  }

  @Post(':id/care-items')
  @HttpCode(200)
  async createCareItem(@Param('id') id: string, @Request() req, @Body() dto: CreateCareItemDto) {
    return this.babyService.createCareItem(id, req.user.id, dto);
  }

  @Put(':id/care-items/:itemId')
  async updateCareItem(@Param('id') id: string, @Param('itemId') itemId: string, @Request() req, @Body() dto: UpdateCareItemDto) {
    return this.babyService.updateCareItem(id, itemId, req.user.id, dto.done);
  }

  @Delete(':id/care-items/:itemId')
  @HttpCode(200)
  async deleteCareItem(@Param('id') id: string, @Param('itemId') itemId: string, @Request() req) {
    await this.babyService.deleteCareItem(id, itemId, req.user.id);
  }

  @Put(':id')
  @HttpCode(200)
  async update(
    @Param('id') id: string,
    @Request() req,
    @Body() updateBabyDto: UpdateBabyDto,
  ) {
    const baby = await this.babyService.update(id, req.user.id, updateBabyDto);
    return baby;
  }

  @Delete(':id')
  @HttpCode(200)
  async remove(@Param('id') id: string, @Request() req) {
    await this.babyService.remove(id, req.user.id);
  }
}
