import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getRoot() {
    return { status: 'ok', service: 'perancangan-pemrograman-web-be' };
  }

  @Get('health')
  getHealth() {
    return { status: 'ok' };
  }
}
