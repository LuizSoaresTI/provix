/**
 * Configuracao carregada apenas se o editor nao passar customConfig: ''.
 * A barra e os plugins do Provix ficam em ContractTemplateEditor.tsx.
 */
CKEDITOR.editorConfig = function (config) {
  config.language = 'pt-br';
  config.versionCheck = false;
  config.allowedContent = true;
  config.disallowedContent = 'script; *[on*]';
};
