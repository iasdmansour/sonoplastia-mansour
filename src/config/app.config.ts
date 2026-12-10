/**
 * Ajustes do app que NÃO ficam no banco. O resto (nome da igreja, cor, logo,
 * horários etc.) o diretor muda dentro do app, em Configurações.
 */
export const appConfig = {
  /** Nome padrão exibido antes de o diretor configurar */
  nomeApp: 'Sonoplastia Mansour',
  nomeIgrejaPadrao: 'Igreja Mansour',

  /**
   * Endereço do SITE DE VALIDAÇÃO (o outro projeto, sonoplastia-validacao).
   * É o endereço que vai dentro do QR code da carteirinha e do certificado.
   * Exemplo: 'https://seuusuario.github.io/sonoplastia-validacao/'
   * (com a barra no final).
   */
  urlValidacao: 'https://iasdmansour.github.io/sonoplastia-mansour-validar/',

  /**
   * Repositório do GitHub onde este app está publicado, no formato
   * 'usuario/repositorio'. Só é usado no "disparo imediato" opcional das
   * notificações (Configurações > Notificações). Pode deixar assim.
   */
  repositorioGithub: 'iasdmansour/sonoplastia-mansour',
  /** Branch principal do repositório */
  branchGithub: 'main',
  /** Nome do arquivo do workflow que envia as notificações */
  workflowNotificar: 'notificar.yml',
};
