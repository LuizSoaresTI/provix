import { ApprovePreRegistrationDto } from '../../isp/pre-registrations/dto/approve-pre-registration.dto';
import { RejectPreRegistrationDto } from '../../isp/pre-registrations/dto/reject-pre-registration.dto';
import { SubmitPreRegistrationDto } from '../../isp/pre-registrations/dto/submit-pre-registration.dto';
import { PublicApprovePreRegistrationDto } from './dto/public-approve-pre-registration.dto';
import { PublicRejectPreRegistrationDto } from './dto/public-reject-pre-registration.dto';
import { PublicSubmitPreRegistrationDto } from './dto/public-submit-pre-registration.dto';

export function toSubmitPreRegistrationDto(dto: PublicSubmitPreRegistrationDto): SubmitPreRegistrationDto {
  return {
    name: dto.name,
    cpfCnpj: dto.cpf_cnpj,
    personType: dto.person_type,
    rg: dto.rg,
    inscricaoEstadual: dto.inscricao_estadual,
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
    addressIbgeCode: dto.address_ibge_code,
    addressZone: dto.address_zone,
    addressZip: dto.address_zip,
    addressLat: dto.address_lat,
    addressLng: dto.address_lng,
    notes: dto.notes || dto.observacao,
    servicePlanId: dto.service_plan_id,
    dueDay: dto.due_day,
  };
}

export function toApprovePreRegistrationDto(dto: PublicApprovePreRegistrationDto): ApprovePreRegistrationDto {
  return {
    popId: dto.pop_id,
    nasId: dto.nas_id,
    pppoeUsername: dto.pppoe_username,
    pppoePassword: dto.pppoe_password,
    macAddress: dto.mac_address,
    paymentAccountId: dto.payment_account_id,
    paymentMethod: dto.payment_method,
    installAddressSameAsClient: dto.install_address_same_as_client,
    installAddressStreet: dto.install_address_street,
    installAddressNumber: dto.install_address_number,
    installAddressComplement: dto.install_address_complement,
    installAddressNeighborhood: dto.install_address_neighborhood,
    installAddressCity: dto.install_address_city,
    installAddressState: dto.install_address_state,
    installAddressIbgeCode: dto.install_address_ibge_code,
    installAddressZone: dto.install_address_zone,
    installAddressZip: dto.install_address_zip,
    installAddressLat: dto.install_address_lat,
    installAddressLng: dto.install_address_lng,
  };
}

export function toRejectPreRegistrationDto(dto: PublicRejectPreRegistrationDto): RejectPreRegistrationDto {
  return { reason: dto.reason };
}
