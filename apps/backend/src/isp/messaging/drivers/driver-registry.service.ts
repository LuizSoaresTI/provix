import { BadRequestException, Injectable } from '@nestjs/common';
import { MessagingDriver } from './messaging-driver.interface';
import { HttpGenericDriver } from './http-generic.driver';

export const MESSAGING_DRIVERS = ['http_generic'] as const;
export type MessagingDriverName = (typeof MESSAGING_DRIVERS)[number];

@Injectable()
export class DriverRegistryService {
  private readonly drivers: Record<string, MessagingDriver>;

  constructor(private httpGenericDriver: HttpGenericDriver) {
    this.drivers = {
      http_generic: this.httpGenericDriver,
    };
  }

  getDriver(name: string): MessagingDriver {
    const driver = this.drivers[String(name ?? '').trim()];
    if (!driver) {
      throw new BadRequestException(
        `Driver de mensageria nao suportado: ${name}. Disponiveis: ${this.listDrivers().join(', ')}`,
      );
    }
    return driver;
  }

  listDrivers(): string[] {
    return Object.keys(this.drivers);
  }
}
