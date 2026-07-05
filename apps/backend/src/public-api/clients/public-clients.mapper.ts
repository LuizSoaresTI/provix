import { CreateClientDto } from '../../isp/clients/dto/create-client.dto';
import { UpdateClientDto } from '../../isp/clients/dto/update-client.dto';
import { PublicCreateClientDto } from './dto/public-create-client.dto';
import { PublicUpdateClientDto } from './dto/public-update-client.dto';

export function toCreateClientDto(dto: PublicCreateClientDto): CreateClientDto {
  return {
    name: dto.name,
    cpfCnpj: dto.cpf_cnpj,
    personType: dto.person_type,
    email: dto.email,
    phone: dto.phone,
    whatsapp: dto.whatsapp,
    birthDate: dto.birth_date,
    addressStreet: dto.address_street,
    addressNumber: dto.address_number,
    addressComplement: dto.address_complement,
    addressNeighborhood: dto.address_neighborhood,
    addressCity: dto.address_city,
    addressState: dto.address_state,
    addressZip: dto.address_zip,
    notes: dto.notes,
  };
}

export function toUpdateClientDto(dto: PublicUpdateClientDto): UpdateClientDto {
  const mapped: UpdateClientDto = {};
  if (dto.name !== undefined) mapped.name = dto.name;
  if (dto.cpf_cnpj !== undefined) mapped.cpfCnpj = dto.cpf_cnpj;
  if (dto.person_type !== undefined) mapped.personType = dto.person_type;
  if (dto.email !== undefined) mapped.email = dto.email;
  if (dto.phone !== undefined) mapped.phone = dto.phone;
  if (dto.whatsapp !== undefined) mapped.whatsapp = dto.whatsapp;
  if (dto.birth_date !== undefined) mapped.birthDate = dto.birth_date;
  if (dto.address_street !== undefined) mapped.addressStreet = dto.address_street;
  if (dto.address_number !== undefined) mapped.addressNumber = dto.address_number;
  if (dto.address_complement !== undefined) mapped.addressComplement = dto.address_complement;
  if (dto.address_neighborhood !== undefined) mapped.addressNeighborhood = dto.address_neighborhood;
  if (dto.address_city !== undefined) mapped.addressCity = dto.address_city;
  if (dto.address_state !== undefined) mapped.addressState = dto.address_state;
  if (dto.address_zip !== undefined) mapped.addressZip = dto.address_zip;
  if (dto.notes !== undefined) mapped.notes = dto.notes;
  return mapped;
}
