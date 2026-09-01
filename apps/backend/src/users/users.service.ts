import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private usersRepository: Repository<User>,
    @InjectDataSource()
    private dataSource: DataSource,
  ) {}

  async findAll(): Promise<Partial<User>[]> {
    const users = await this.usersRepository.find({
      order: { created_at: 'DESC' },
    });
    return users.map((user) => this.publicUser(user));
  }

  async findOne(id: string): Promise<Partial<User> | null> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) return null;
    return this.publicUser(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { email } });
  }

  async findById(id: string): Promise<User | null> {
    return this.usersRepository.findOne({ where: { id } });
  }

  private publicUser(user: User): Partial<User> {
    const {
      password_hash,
      totp_secret_encrypted,
      totp_pending_secret_encrypted,
      totp_backup_codes_hashed,
      totp_pending_expires_at,
      ...rest
    } = user;
    return rest;
  }

  async updateLastLogin(id: string): Promise<void> {
    await this.usersRepository.update(id, { last_login_at: new Date() });
  }

  async bumpTokenVersion(userId: string): Promise<void> {
    await this.dataSource.query(
      `
      UPDATE \`provix_core\`.\`users\`
      SET token_version = token_version + 1
      WHERE id = ?
    `,
      [userId],
    );
  }
}
