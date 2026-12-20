import { SelectField } from "../../../../shared/ui/forms/SelectField";
import { getApiErrorCode } from "../../../../shared/hooks/UseSaveError";
import EditProperty from "../../../../shared/list-element/ui/edit-property/EditProperty";
import { CategoryType } from "../../domain/Attraction.types";
import { changeAttractionCategory } from "../../infra/ManagerApi";
import { useAttractionCategoryFormField } from "../add-attraction/AddAttraction.config";
import { useEditAttractionCategoryStyles } from "./EditAttractionCategory.styles";
import { EditAttractionCategoryProps } from "./ListAttraction.types";

const categoryOptions = Object.values(CategoryType)
  .filter((x) => typeof x !== "number")
  .map((category) => ({
    value: category,
    label: category
  }));

const EditAttractionCategory: React.FunctionComponent<
  EditAttractionCategoryProps
> = (props) => {
  const classes = useEditAttractionCategoryStyles();
  const { formFields, isFormValid } = useAttractionCategoryFormField();

  return (
    <EditProperty
      editIconAriaLabel={`Change attraction category from ${props.category}`}
      text={props.category}
      saveErrorMessage={(error) =>
        error instanceof Error &&
        getApiErrorCode(error) === "RESOURCE_HAS_DEPENDENCIES"
          ? error.message
          : "The attraction category wasn't saved. Review the category and try again."
      }
      onUpdateClick={async () => {
        if (!formFields.category.value) return false;
        await changeAttractionCategory(
          String(props.attractionId),
          formFields.category.value
        );
        props.onUpdateClick();
      }}
      isFormValid={isFormValid}
    >
      <SelectField
        {...formFields.category}
        choices={categoryOptions}
        className={classes.select}
      />
    </EditProperty>
  );
};

export default EditAttractionCategory;
