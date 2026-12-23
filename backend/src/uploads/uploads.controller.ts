import {
  BadRequestException,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { randomBytes } from 'crypto';
import { existsSync, mkdirSync } from 'fs';
import { extname, join } from 'path';
import { diskStorage } from 'multer';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { Roles } from '../auth/roles.decorator';

const UPLOAD_DIR = join(process.cwd(), 'uploads');

function ensureUploadDir() {
  if (!existsSync(UPLOAD_DIR)) {
    mkdirSync(UPLOAD_DIR, { recursive: true });
  }
}

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  @Post('image')
  @ApiBearerAuth()
  @ApiConsumes('multipart/form-data')
  @UseGuards(JwtAuthGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          ensureUploadDir();
          cb(null, UPLOAD_DIR);
        },
        filename: (_req, file, cb) => {
          const ext = (extname(file.originalname) || '.jpg').toLowerCase();
          const name = `menu-${Date.now()}-${randomBytes(4).toString('hex')}${ext}`;
          cb(null, name);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ext = (extname(file.originalname) || '').toLowerCase();
        const allowedExts = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'];
        if (file.mimetype.startsWith('image/') || allowedExts.includes(ext)) {
          return cb(null, true);
        }
        return cb(new BadRequestException('Chỉ chấp nhận tập tin hình ảnh (JPG, PNG, WebP)'), false);
      },
    }),
  )
  uploadImage(
    @UploadedFile() file: { filename: string; mimetype: string; size: number } | undefined,
    @Req() req: any,
  ) {
    if (!file) {
      throw new BadRequestException('Không tìm thấy file ảnh gửi lên');
    }
    const protocol = req.protocol || 'http';
    const host = req.get('host') || `localhost:${process.env.PORT || 4000}`;
    const url = `${protocol}://${host}/uploads/${file.filename}`;
    return {
      url,
      path: `/uploads/${file.filename}`,
      size: file.size,
      mimetype: file.mimetype,
    };
  }
}
