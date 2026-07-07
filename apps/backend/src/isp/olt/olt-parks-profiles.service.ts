import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CreateParksPortProfileDto } from './dto/create-parks-port-profile.dto';
import { UpdateParksPortProfileDto } from './dto/update-parks-port-profile.dto';
import { OltService } from './olt.service';

@Injectable()
export class OltParksProfilesService {
  constructor(
    @InjectDataSource() private dataSource: DataSource,
    private oltService: OltService,
  ) {}

  private schema(slug: string) {
    return `provix_isp_${slug}`;
  }

  async list(slug: string, oltId: number) {
    await this.assertParksOlt(slug, oltId);

    return this.dataSource.query(
      `
      SELECT id, olt_id, gpon_port, mode, vlan, flow_profile,
             vlan_translation_profile, created_at, updated_at
      FROM \`${this.schema(slug)}\`.olt_parks_port_profiles
      WHERE olt_id = ?
      ORDER BY gpon_port ASC, mode ASC
    `,
      [oltId],
    );
  }

  async create(slug: string, oltId: number, data: CreateParksPortProfileDto) {
    await this.assertParksOlt(slug, oltId);
    this.validateBridgeProfile(data.mode, data.vlan_translation_profile);

    const result = await this.dataSource.query(
      `
      INSERT INTO \`${this.schema(slug)}\`.olt_parks_port_profiles
        (olt_id, gpon_port, mode, vlan, flow_profile, vlan_translation_profile)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
      [
        oltId,
        data.gpon_port,
        data.mode,
        data.vlan,
        data.flow_profile,
        data.vlan_translation_profile || null,
      ],
    );

    return { id: result.insertId, message: 'Perfil Parks criado com sucesso' };
  }

  async update(slug: string, id: number, data: UpdateParksPortProfileDto) {
    const profile = await this.findOne(slug, id);
    const mode = data.mode ?? profile.mode;
    const vlanTranslation =
      data.vlan_translation_profile !== undefined
        ? data.vlan_translation_profile
        : profile.vlan_translation_profile;
    this.validateBridgeProfile(mode, vlanTranslation);

    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];

    const fields: (keyof UpdateParksPortProfileDto)[] = [
      'gpon_port',
      'mode',
      'vlan',
      'flow_profile',
      'vlan_translation_profile',
    ];

    for (const field of fields) {
      if (data[field] !== undefined) {
        sets.push(`${field} = ?`);
        params.push(data[field]);
      }
    }

    params.push(id);
    await this.dataSource.query(
      `
      UPDATE \`${this.schema(slug)}\`.olt_parks_port_profiles
      SET ${sets.join(', ')}
      WHERE id = ?
    `,
      params,
    );

    return { message: 'Perfil Parks atualizado' };
  }

  async remove(slug: string, id: number) {
    await this.findOne(slug, id);
    await this.dataSource.query(
      `DELETE FROM \`${this.schema(slug)}\`.olt_parks_port_profiles WHERE id = ?`,
      [id],
    );
    return { message: 'Perfil Parks removido' };
  }

  async findProfileForProvision(
    slug: string,
    oltId: number,
    gponPort: number,
    mode: 'bridge' | 'router',
  ) {
    const [profile] = await this.dataSource.query(
      `
      SELECT id, olt_id, gpon_port, mode, vlan, flow_profile, vlan_translation_profile
      FROM \`${this.schema(slug)}\`.olt_parks_port_profiles
      WHERE olt_id = ? AND gpon_port = ? AND mode = ?
      LIMIT 1
    `,
      [oltId, gponPort, mode],
    );
    return profile || null;
  }

  private async findOne(slug: string, id: number) {
    const [profile] = await this.dataSource.query(
      `
      SELECT id, olt_id, gpon_port, mode, vlan, flow_profile,
             vlan_translation_profile, created_at, updated_at
      FROM \`${this.schema(slug)}\`.olt_parks_port_profiles
      WHERE id = ?
      LIMIT 1
    `,
      [id],
    );
    if (!profile) throw new NotFoundException('Perfil Parks nao encontrado');
    return profile;
  }

  private async assertParksOlt(slug: string, oltId: number) {
    const olt = await this.oltService.findOne(slug, oltId);
    if ((olt.vendor || 'huawei') !== 'parks') {
      throw new BadRequestException('Perfis Parks so podem ser gerenciados em OLTs com vendor parks');
    }
    return olt;
  }

  private validateBridgeProfile(mode: string, vlanTranslationProfile?: string | null) {
    if (mode === 'bridge' && !vlanTranslationProfile?.trim()) {
      throw new BadRequestException(
        'vlan_translation_profile e obrigatorio quando mode=bridge',
      );
    }
  }
}
