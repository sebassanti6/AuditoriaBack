import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

// Tipos de columna que existen igual en MySQL y en la base local (SQLite).
const Texto = (length = 200) => Column({ type: 'varchar', length, default: '' });
const Largo = () => Column({ type: 'text', nullable: true });
const Num = (porDefecto = 0) => Column({ type: 'double', default: porDefecto });
const Ent = (porDefecto = 0) => Column({ type: 'int', default: porDefecto });
const Bool = (porDefecto = false) => Column({ type: 'boolean', default: porDefecto });
const Json = () => Column({ type: 'simple-json', nullable: true });
const Fecha = () => Column({ type: 'varchar', length: 10, default: '' });

@Entity()
export class Organizacion {
  @PrimaryGeneratedColumn() id!: number;
  @Texto() nombre!: string;
  @Texto(30) tipo!: string;
  @Bool() demo!: boolean;
  @Json() parametros!: Record<string, number> | null;
  @CreateDateColumn() creado!: Date;
}

@Entity()
export class Usuario {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Ent() orgId!: number;
  @Texto() nombre!: string;
  @Column({ type: 'varchar', length: 190, unique: true }) correo!: string;
  @Texto(255) clave!: string;
  @Texto(20) rol!: string;
  @Bool(true) activo!: boolean;
}

@Entity()
export class Sesion {
  @PrimaryColumn({ type: 'varchar', length: 64 }) id!: string;
  @Ent() usuarioId!: number;
  @Column({ type: 'double' }) expira!: number;
}

/** Todo registro de trabajo pertenece a una organización. */
export abstract class DeOrganizacion {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Ent() orgId!: number;
  @CreateDateColumn() creado!: Date;
  @UpdateDateColumn() actualizado!: Date;
}

@Entity()
export class Sujeto extends DeOrganizacion {
  @Texto() nombre!: string;
  @Texto(30) nit!: string;
  @Texto(60) tipo!: string;
  @Texto(100) municipio!: string;
  @Texto(20) categoria!: string;
  @Num() presupuesto!: number;
  @Ent() ultimaAuditoria!: number;
  @Ent() recursos!: number;
  @Ent() hallazgos!: number;
  @Ent() controlMicro!: number;
  @Bool() ultimaFenecida!: boolean;
  @Bool() ultimaConFiscales!: boolean;
  @Largo() observaciones!: string | null;
}

@Entity()
export class Actividad extends DeOrganizacion {
  @Texto() nombre!: string;
  @Ent() auditoriaId!: number;
  @Texto() responsable!: string;
  @Fecha() inicio!: string;
  @Fecha() fin!: string;
  @Num() avance!: number;
}

@Entity()
export class Auditoria extends DeOrganizacion {
  @Texto(40) codigo!: string;
  @Ent() sujetoId!: number;
  @Texto(10) tipo!: string;
  @Ent() vigencia!: number;
  @Largo() objetivo!: string | null;
  @Largo() alcance!: string | null;
  @Texto(500) equipo!: string;
  @Texto(20) fase!: string;
  @Fecha() inicio!: string;
  @Fecha() fin!: string;
  @Fecha() comunicado!: string;
  @Bool() prorroga!: boolean;
  @Fecha() liberado!: string;
  @Json() datos!: Record<string, any> | null;
}

@Entity()
export class Riesgo extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Texto(40) macroproceso!: string;
  @Texto() proceso!: string;
  @Largo() descripcion!: string | null;
  @Largo() recorrido!: string | null;
  @Ent(1) probabilidad!: number;
  @Ent(1) impacto!: number;
  @Bool() fraude!: boolean;
  /** Número en el catálogo de riesgos fiscales de Función Pública; 0 si no aplica. */
  @Ent() puntoFiscal!: number;
  @Largo() control!: string | null;
  @Num() apropiado!: number;
  @Num() tipoControl!: number;
  @Num() frecuencia!: number;
  @Num() segregacion!: number;
  @Num() documentacion!: number;
  @Num() clase!: number;
  @Num() eficiencia!: number;
}

@Entity()
export class Fuente extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Texto() norma!: string;
  @Texto() articulo!: string;
  @Largo() contenido!: string | null;
}

@Entity()
export class Hallazgo extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Texto() titulo!: string;
  @Largo() condicion!: string | null;
  @Largo() criterio!: string | null;
  @Largo() causa!: string | null;
  @Largo() efecto!: string | null;
  @Bool() fiscal!: boolean;
  @Bool() disciplinario!: boolean;
  @Bool() penal!: boolean;
  @Bool() sancionatorio!: boolean;
  @Texto(20) afecta!: string;
  @Texto(20) efectoTipo!: string;
  @Num() efectoValor!: number;
  @Bool() cualitativo!: boolean;
  @Num() cuantia!: number;
  @Texto(500) responsables!: string;
  @Texto(20) estado!: string;
  @Largo() respuesta!: string | null;
  @Largo() analisis!: string | null;
  /** Códigos de los papeles de trabajo que lo soportan. */
  @Texto(300) papeles!: string;
}

@Entity()
export class Beneficio extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Texto(20) tipo!: string;
  @Largo() descripcion!: string | null;
  @Num() valor!: number;
}

@Entity()
export class Accion extends DeOrganizacion {
  @Ent() hallazgoId!: number;
  @Largo() accion!: string | null;
  @Texto(500) meta!: string;
  @Texto() responsable!: string;
  @Fecha() inicio!: string;
  @Fecha() fin!: string;
  @Texto(20) cumplimiento!: string;
  @Texto(20) efectividad!: string;
  @Largo() seguimiento!: string | null;
}

@Entity()
export class Papel extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Texto(40) codigo!: string;
  @Texto() nombre!: string;
  @Largo() contenido!: string | null;
  @Texto(200) marcas!: string;
  @Texto(300) referencias!: string;
  @Ent(1) version!: number;
  @Texto(64) archivo!: string;
  @Texto(255) archivoNombre!: string;
}

@Entity()
export class PapelVersion extends DeOrganizacion {
  @Index() @Ent() papelId!: number;
  @Ent() version!: number;
  @Texto() nombre!: string;
  @Largo() contenido!: string | null;
  @Texto(200) marcas!: string;
  @Texto(300) referencias!: string;
  @Texto(64) archivo!: string;
  @Texto(255) archivoNombre!: string;
  @Texto() autor!: string;
}

@Entity()
export class Memoria extends DeOrganizacion {
  @Ent() auditoriaId!: number;
  @Fecha() fecha!: string;
  @Texto() tema!: string;
  @Texto(500) asistentes!: string;
  @Largo() desarrollo!: string | null;
  @Largo() compromisos!: string | null;
}

@Entity()
export class Contrato extends DeOrganizacion {
  @Ent() sujetoId!: number;
  @Texto(100) numero!: string;
  @Texto() contratista!: string;
  @Texto(30) nitContratista!: string;
  @Largo() objeto!: string | null;
  @Texto(80) modalidad!: string;
  @Num() valorInicial!: number;
  @Num() adiciones!: number;
  @Num() pagado!: number;
  @Num() avance!: number;
  @Fecha() fecha!: string;
  @Texto() supervisor!: string;
}

@Entity()
export class Bitacora {
  @PrimaryGeneratedColumn() id!: number;
  @Index() @Ent() orgId!: number;
  @Texto() usuario!: string;
  @Texto(20) accion!: string;
  @Texto(40) entidad!: string;
  @Ent() entidadId!: number;
  @CreateDateColumn() creado!: Date;
}

export const entidades = [
  Organizacion, Usuario, Sesion, Sujeto, Actividad, Auditoria, Riesgo, Fuente, Hallazgo,
  Beneficio, Accion, Papel, PapelVersion, Memoria, Contrato, Bitacora,
];
