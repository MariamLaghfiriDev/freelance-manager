import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return { name: 'freelance-manager-api', status: 'ok' };
  }
}
