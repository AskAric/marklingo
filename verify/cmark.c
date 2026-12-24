// Lets Node call cmark-gfm. `parse(markdown)` returns the tree it reads as JSON, for verify/cmark.ts.
// Text is a string. Any other node is [type, [what cmark-gfm says of it], [the nodes in it]].
#include <node_api.h>
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "cmark-gfm-core-extensions.h"
#include "cmark-gfm-extension_api.h"
#include "cmark-gfm.h"

typedef struct {
  char *text;
  size_t length, size;
} Buffer;

static void add(Buffer *out, const char *text, size_t length) {
  if (out->length + length > out->size) {
    out->size = (out->length + length) * 2;
    out->text = realloc(out->text, out->size);
    if (!out->text) abort();
  }
  memcpy(out->text + out->length, text, length);
  out->length += length;
}

static void add_plain(Buffer *out, const char *text) { add(out, text, strlen(text)); }

static void add_string(Buffer *out, const char *text) {
  add(out, "\"", 1);
  for (; text && *text; text++) {
    char escaped[8];
    unsigned char c = (unsigned char)*text;
    if (c == '"' || c == '\\') add(out, (char[]){'\\', *text}, 2);
    else if (c < 0x20) add(out, escaped, (size_t)snprintf(escaped, sizeof escaped, "\\u%04x", c));
    else add(out, text, 1);
  }
  add(out, "\"", 1);
}

/** What cmark-gfm says of a node, apart from its type and what is in it. */
static void add_facts(Buffer *out, cmark_node *node, const char *type) {
  char number[16];
  if (!strcmp(type, "heading")) {
    snprintf(number, sizeof number, "%d", cmark_node_get_heading_level(node));
    add_string(out, number);
  } else if (!strcmp(type, "list")) {
    snprintf(number, sizeof number, "%d", cmark_node_get_list_start(node));
    add_string(out, cmark_node_get_list_type(node) == CMARK_ORDERED_LIST ? number : "-");
  } else if (!strcmp(type, "tasklist")) {
    add_string(out, cmark_gfm_extensions_get_tasklist_item_checked(node) ? "x" : " ");
  } else if (!strcmp(type, "code_block")) {
    add_string(out, cmark_node_get_fence_info(node));
    add_plain(out, ",");
    add_string(out, cmark_node_get_literal(node));
  } else if (!strcmp(type, "link") || !strcmp(type, "image")) {
    add_string(out, cmark_node_get_url(node));
    add_plain(out, ",");
    add_string(out, cmark_node_get_title(node));
  } else if (!strcmp(type, "table")) {
    const uint8_t *sides = cmark_gfm_extensions_get_table_alignments(node);
    for (uint16_t i = 0; i < cmark_gfm_extensions_get_table_columns(node); i++) {
      if (i > 0) add_plain(out, ",");
      add_string(out, sides[i] == 'l' ? "left" : sides[i] == 'c' ? "center" : sides[i] == 'r' ? "right" : "");
    }
  } else if (cmark_node_get_literal(node)) {
    add_string(out, cmark_node_get_literal(node));
  }
}

static void add_tree(Buffer *out, cmark_node *root) {
  cmark_iter *iter = cmark_iter_new(root);
  cmark_event_type event;
  while ((event = cmark_iter_next(iter)) != CMARK_EVENT_DONE) {
    cmark_node *node = cmark_iter_get_node(iter);
    const char *type = cmark_node_get_type_string(node);
    if (event == CMARK_EVENT_ENTER) {
      if (cmark_node_previous(node) && node != root) add_plain(out, ",");
      if (cmark_node_get_type(node) == CMARK_NODE_TEXT) {
        add_string(out, cmark_node_get_literal(node));
        continue;
      }
      add_plain(out, "[");
      add_string(out, type);
      add_plain(out, ",[");
      add_facts(out, node, type);
      add_plain(out, "],[");
      // The iterator does not come back to nodes that cannot have others in them.
      switch (cmark_node_get_type(node)) {
      case CMARK_NODE_HTML_BLOCK: case CMARK_NODE_THEMATIC_BREAK: case CMARK_NODE_CODE_BLOCK: case CMARK_NODE_SOFTBREAK:
      case CMARK_NODE_LINEBREAK: case CMARK_NODE_CODE: case CMARK_NODE_HTML_INLINE: add_plain(out, "]]"); break;
      default: break;
      }
    } else {
      add_plain(out, "]]");
    }
  }
  cmark_iter_free(iter);
}

// cmark-gfm keeps the signs of its extensions in variables that all threads share.
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;

static cmark_node *parse(const char *markdown, size_t length) {
  static const char *EXTENSIONS[] = {"table", "strikethrough", "autolink", "tasklist"};
  pthread_mutex_lock(&lock);
  cmark_gfm_core_extensions_ensure_registered();
  cmark_parser *parser = cmark_parser_new(CMARK_OPT_FOOTNOTES);
  for (size_t i = 0; i < sizeof EXTENSIONS / sizeof *EXTENSIONS; i++) {
    cmark_syntax_extension *extension = cmark_find_syntax_extension(EXTENSIONS[i]);
    if (!extension || !cmark_parser_attach_syntax_extension(parser, extension)) abort();
  }
  cmark_parser_feed(parser, markdown, length);
  cmark_node *root = cmark_parser_finish(parser);
  cmark_parser_free(parser);
  pthread_mutex_unlock(&lock);
  return root;
}

static napi_value js_parse(napi_env env, napi_callback_info info) {
  size_t count = 1, length = 0;
  napi_value argument, result = NULL;
  napi_get_cb_info(env, info, &count, &argument, NULL, NULL);
  if (count < 1 || napi_get_value_string_utf8(env, argument, NULL, 0, &length) != napi_ok) {
    napi_throw_type_error(env, NULL, "parse() needs a string");
    return NULL;
  }
  char *markdown = malloc(length + 1);
  if (!markdown) abort();
  napi_get_value_string_utf8(env, argument, markdown, length + 1, &length);
  cmark_node *root = parse(markdown, length);
  Buffer out = {0};
  add_tree(&out, root);
  napi_create_string_utf8(env, out.text, out.length, &result);
  cmark_node_free(root);
  free(out.text);
  free(markdown);
  return result;
}

NAPI_MODULE_INIT() {
  napi_value function;
  napi_create_function(env, "parse", NAPI_AUTO_LENGTH, js_parse, NULL, &function);
  napi_set_named_property(env, exports, "parse", function);
  return exports;
}
